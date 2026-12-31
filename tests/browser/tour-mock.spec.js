const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const sharp = require('sharp');
const { test, expect } = require('@playwright/test');

const output = path.resolve(__dirname, '../../output/playwright');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const view = page => page.evaluate(() => ({
  pano: document.querySelector('#pano canvas').getBoundingClientRect().toJSON(),
  camera: [viewer.getScene(), viewer.getPitch(), viewer.getYaw(), viewer.getHfov()]
}));

test.beforeAll(() => execFileSync(process.execPath, [path.resolve(__dirname, '../../docs/mockups/tour/pack.cjs')]));
test.beforeEach(async ({ page }) => {
  await page.goto(pathToFileURL(path.join(output, 'Hemisphere.html')).href);
  await expect(page.locator('#place')).toHaveText('チャペル');
});

async function iconRow(page, selector, names, minSize) {
  const items = await page.locator(selector + ' button:visible').evaluateAll(buttons => buttons.map(button => {
    const svg = button.querySelector('svg[aria-hidden=true]');
    return {
      name: button.getAttribute('aria-label'), title: button.title, text: button.textContent.trim(),
      icon: svg && parseFloat(getComputedStyle(svg).width), size: Math.min(button.offsetWidth, button.offsetHeight),
      left: button.offsetLeft, right: button.offsetLeft + button.offsetWidth, top: button.offsetTop
    };
  }));
  expect(items.map(item => item.name)).toEqual(names);
  for (const [i, item] of items.entries()) {
    expect(item.title).toBe(item.name);
    expect(item.text).toBe('');
    expect(item.icon).toBeGreaterThanOrEqual(20);
    expect(item.icon).toBeLessThanOrEqual(22);
    expect(item.size).toBeGreaterThanOrEqual(minSize);
    expect(item.top).toBe(items[0].top);
    if (i) expect(item.left).toBeGreaterThan(items[i - 1].right);
  }
}

test('右上の操作を畳むとメニューとタブ移動先を隠し、再展開しても視点を保つ', async ({ page }) => {
  const toggle = button(page, '操作を畳む');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const actions = page.locator('#' + await toggle.getAttribute('aria-controls'));
  await expect(actions).toBeVisible();
  await page.evaluate(() => viewer.lookAt(12, 51, 82, false));
  const before = await view(page);
  await button(page, 'その他の操作').click();
  await expect(page.locator('#menu')).toBeVisible();
  await toggle.press('Enter');
  const open = button(page, '操作を開く');
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  await expect(open).toBeFocused();
  await expect(actions).toBeHidden();
  await expect(page.locator('#menu')).toBeHidden();
  await expect(page.locator('#more')).toHaveAttribute('aria-expanded', 'false');
  await iconRow(page, '.tools', ['操作を開く'], 34);
  await expect(open.locator('circle:visible')).toHaveCount(3);
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('.tools :focus')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(open).toBeFocused();
  await page.keyboard.press('Space');
  await expect(toggle).toBeFocused();
  await expect(actions).toBeVisible();
  await expect(page.locator('#menu')).toBeHidden();
  await button(page, 'その他の操作').click();
  await button(page, '写真だけ見る').click();
  await expect(page.locator('.tools')).toBeHidden();
  await button(page, '操作を表示').click();
  await expect(button(page, 'その他の操作')).toBeFocused();
  expect(await view(page)).toEqual(before);
});

test.describe('右上の操作と編集ボタン', () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 568 } });

  test('右上のガラス面はロゴと状態に重ならず、編集とプレビューでも一列に収まる', async ({ page }) => {
    const tools = page.locator('.tools');
    const mode = page.locator('#mode');
    const names = ['最初の場所に戻る', 'ダーク表示', '全画面表示', 'その他の操作', '操作を畳む'];
    await expect(tools).toHaveCSS('backdrop-filter', /blur/);
    for (const name of ['編集', 'プレビュー', '編集に戻る']) {
      await iconRow(page, '.tools', [name, ...names], 34);
      await expect(mode.locator('svg circle:visible')).toHaveCount(name === 'プレビュー' ? 1 : 0);
      for (const [width, height] of [[320,568], [360,640], [361,640], [375,667], [390,844], [430,932], [844,390], [1360,810]]) {
        await page.setViewportSize({ width, height });
        const brand = await page.locator('.brand').boundingBox();
        const bar = await tools.boundingBox();
        expect(bar.x, name + width).toBeGreaterThan(brand.x + brand.width);
        expect(bar.x + bar.width).toBeLessThanOrEqual(width);
        expect(bar.height).toBeLessThanOrEqual(46);
      }
      await page.setViewportSize({ width: 320, height: 568 });
      const before = await view(page);
      await button(page, '操作を畳む').tap();
      await expect(button(page, '操作を開く')).toBeFocused();
      const folded = await tools.boundingBox();
      expect(folded.width).toBeCloseTo(folded.height);
      await button(page, '操作を開く').tap();
      await button(page, name).tap();
      expect(await view(page)).toEqual(before);
    }
  });

  test('編集と位置調整のSVGボタンは44px以上で、畳んでも入力を保存できる', async ({ page }) => {
    await button(page, '編集').tap();
    await button(page, '礼拝席').tap();
    await iconRow(page, '#editor footer', ['位置を調整', '取消', '保存'], 44);
    await expect(button(page, '保存').locator('svg')).toHaveCSS('stroke', 'rgb(255, 255, 255)');
    await page.getByLabel('タイトル').fill('入口の席');
    await button(page, '操作を畳む').tap();
    await button(page, '位置を調整').tap();
    await iconRow(page, '#adjust', ['戻す', 'やり直す', '調整を終了'], 44);
    await page.touchscreen.tap(70, 180);
    await button(page, '戻す').tap();
    await button(page, 'やり直す').tap();
    await button(page, '調整を終了').tap();
    await button(page, '操作を開く').tap();
    await expect(button(page, 'プレビュー')).toBeDisabled();
    await button(page, '保存').tap();
    await expect(button(page, '入口の席')).toBeVisible();
  });
});

test('閲覧で6地点を巡り、一覧とホームからも移動できる', async ({ page }) => {
  for (const name of ['回廊', '中庭', '講堂', 'カフェテリア', '屋外コート', 'チャペル']) {
    await button(page, '次の場所').click();
    await expect(page.locator('#place')).toHaveText(name);
  }
  await button(page, '場所の一覧').click();
  await button(page, '中庭').click();
  await expect(page.locator('#count')).toHaveText('3 / 6');
  await button(page, '最初の場所に戻る').click();
  await expect(page.locator('#place')).toHaveText('チャペル');
});

for (const [width, height] of [[1360, 810], [390, 844], [844, 390]]) {
  test.describe(`${width}×${height}`, () => {
    const touch = width !== 1360;
    test.use({ viewport: { width, height }, hasTouch: touch });
    const select = target => touch ? target.tap() : target.click();
    const capture = (page, state) => page.screenshot({ path: path.join(output, 'tour-mock', `${width}-${state}.png`) });

    test('編集パネルを開閉しても画角が変わらない', async ({ page }) => {
      const before = await view(page);
      await expect(button(page, '編集')).toBeVisible();
      await select(button(page, '編集'));
      await expect(page.getByText('モック・保存はこの画面のみ')).toBeVisible();
      await select(button(page, '場所の一覧'));
      await select(button(page, 'スポットを追加'));
      const point = [Math.round(width * .26), Math.round(height * .34)];
      if (touch) await page.touchscreen.tap(...point);
      else await page.mouse.click(...point);
      const editor = page.getByRole('form');
      await expect(editor).toBeVisible();
      await expect(page.locator('#strip')).toBeHidden();
      await expect(page.locator('.dock')).toBeHidden();
      await expect(button(page, 'プレビュー')).toBeDisabled();
      const panel = await editor.boundingBox();
      if (width === 1360) expect(Math.round(panel.x + panel.width)).toBe(1348);
      if (width > 700) expect(panel.width).toBe(340);
      expect(panel.y + panel.height).toBeLessThanOrEqual(height);
      expect(panel.y).toBeGreaterThan(await page.locator('.tools').evaluate(el => el.getBoundingClientRect().bottom));
      await expect(button(page, '保存')).toBeInViewport({ ratio: 1 });
      await expect(button(page, '取消')).toBeInViewport({ ratio: 1 });
      const pin = page.locator('#pano [aria-pressed=true]');
      await expect(pin).toBeVisible();
      const spot = await pin.boundingBox();
      expect(Math.abs(spot.x + spot.width/2 - point[0])).toBeLessThan(2);
      expect(Math.abs(spot.y + spot.height/2 - point[1])).toBeLessThan(2);
      expect(spot.x + spot.width < panel.x || spot.y + spot.height < panel.y).toBe(true);
      expect(await view(page)).toEqual(before);
      await page.getByLabel('タイトル').fill('入口');
      await capture(page, 'edit');
      await select(button(page, '保存'));
      await expect(editor).toBeHidden();
      await select(button(page, '入口'));
      await page.getByLabel('タイトル').fill('取り消す変更');
      await select(button(page, '取消'));
      await select(button(page, 'プレビュー'));
      await select(button(page, '入口'));
      await expect(page.getByRole('heading', { name: '入口' })).toBeVisible();
      await select(button(page, '編集に戻る'));
      await expect(page.getByRole('heading', { name: '入口' })).toBeHidden();
      const after = await view(page);
      expect(after.pano).toEqual(before.pano);
      expect(after.camera).toEqual(before.camera);
    });

    test('解説を開いたまま見回し、添付付きから短い説明へ切り替える', async ({ page }) => {
      const photo = button(page, 'ステンドグラス');
      const short = button(page, '礼拝席');
      const detail = page.getByRole('complementary');
      await expect(photo).toBeVisible();
      if (!touch) {
        await photo.hover();
        await expect(page.getByRole('tooltip')).toHaveText('ステンドグラス');
        await page.mouse.move(10, 180);
        await expect(page.getByRole('tooltip')).toBeHidden();
        await short.focus();
        await expect(page.getByRole('tooltip')).toHaveText('礼拝席');
        await expect(detail).toBeHidden();
      }
      const before = await view(page);
      await select(photo);
      await expect(photo).toHaveAttribute('aria-pressed', 'true');
      await expect(detail.getByRole('heading')).toHaveText('ステンドグラス');
      expect(await view(page)).toEqual(before);
      await expect(detail.locator('audio')).toHaveJSProperty('paused', true);
      const anchor = await detail.boundingBox();
      expect(anchor.y + anchor.height).toBeLessThan((await page.locator('.dock').boundingBox()).y);
      await capture(page, 'detail');
      await select(button(page, '写真を拡大'));
      await expect(page.getByRole('dialog')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(detail).toBeVisible();
      const audio = await detail.locator('audio').elementHandle();
      await audio.evaluate(el => el.play());
      const x = Math.round(width * .24);
      if (touch) {
        const session = await page.context().newCDPSession(page);
        for (const [type, dx] of [['touchStart', 0], ['touchMove', -18], ['touchEnd', -18]]) {
          await session.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: x + dx, y: 140 }] });
        }
      } else {
        await page.mouse.move(x, 140);
        await page.mouse.down();
        await page.mouse.move(x - 18, 140, { steps: 4 });
        await page.mouse.up();
      }
      await expect.poll(async () => (await view(page)).camera[2]).not.toBe(before.camera[2]);
      await expect(detail).toBeVisible();
      await select(short);
      await expect(detail.getByRole('heading')).toHaveText('礼拝席');
      await expect(detail.locator('img, audio, a')).toHaveCount(0);
      expect(await audio.evaluate(el => el.paused)).toBe(true);
      expect(await detail.boundingBox()).toEqual(anchor);
      await expect(page.locator('#pano [aria-pressed=true]')).toHaveCount(1);
      await expect(short).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('Escape');
      await expect(detail).toBeHidden();
      await expect(page.locator('#pano [aria-pressed=true]')).toHaveCount(0);
      if (width === 844) {
        await select(short);
        await select(button(page, '場所の一覧'));
        await expect(page.locator('#strip')).toBeVisible();
        await select(button(page, '場所の一覧'));
        await select(short);
        await select(button(page, '次の場所'));
        await expect(page.locator('#place')).toHaveText('回廊');
      }
    });
  });
}

test('位置調整と回転で入力を保ち、クイズの答えを確認して移動する', async ({ page }) => {
  await expect(button(page, '編集')).toBeVisible();
  await button(page, '編集').click();
  await button(page, '礼拝席').click();
  await page.getByLabel('種類').selectOption({ label: 'クイズ' });
  await page.getByLabel('問題').fill('ここはどこ？');
  await page.getByLabel('答え').fill('チャペル');
  await button(page, '位置を調整').click();
  await expect(page.getByRole('form')).toBeHidden();
  const pin = page.locator('#pano [aria-pressed=true]');
  const original = await pin.boundingBox();
  await page.mouse.click(360, 200);
  const moved = await pin.boundingBox();
  expect(moved).not.toEqual(original);
  await button(page, '戻す').click();
  expect(await pin.boundingBox()).toEqual(original);
  await button(page, 'やり直す').click();
  expect(await pin.boundingBox()).toEqual(moved);
  await page.mouse.move(moved.x + moved.width / 2, moved.y + moved.height / 2);
  await page.mouse.down();
  await page.mouse.move(300, 240, { steps: 5 });
  await page.mouse.up();
  expect((await pin.boundingBox()).x).toBeLessThan(moved.x - 50);
  await button(page, '調整を終了').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByLabel('答え')).toHaveValue('チャペル');
  await page.setViewportSize({ width: 1280, height: 720 });
  await button(page, '保存').click();
  await button(page, 'プレビュー').click();
  await button(page, 'ここはどこ？').press('Space');
  await button(page, '答えを見る').click();
  await expect(page.getByRole('dialog')).toContainText('チャペル');
  await page.keyboard.press('Escape');
  const quiz = button(page, 'ここはどこ？');
  await expect(quiz).toBeFocused();
  await expect(page.locator('#tip')).toBeHidden();
  await quiz.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(quiz).toBeFocused();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.locator('#tip')).toBeHidden();
  await button(page, 'ステンドグラス').press('Enter');
  await expect(page.getByRole('complementary')).toBeVisible();
  await button(page, '回廊へ').click();
  await expect(page.locator('#place')).toHaveText('回廊');
  await expect(page.getByRole('complementary')).toBeHidden();
  await button(page, '編集に戻る').click();
  await expect(page.locator('#place')).toHaveText('回廊');
});

test('編集した移動先とラベルをプレビューに反映し、解説の音声を止める', async ({ page }) => {
  await button(page, '編集').click();
  await button(page, '回廊へ').click();
  await page.getByLabel('移動先').selectOption({ label: '中庭' });
  await expect(page.getByLabel('タイトル')).toHaveValue('中庭へ');
  await button(page, '保存').click();
  await button(page, 'プレビュー').click();
  await button(page, 'ステンドグラス').click();
  const audio = await page.locator('audio').elementHandle();
  await audio.evaluate(el => el.play());
  await button(page, '中庭へ').click();
  await expect(page.locator('#place')).toHaveText('中庭');
  expect(await audio.evaluate(el => el.paused)).toBe(true);
  await button(page, '最初の場所に戻る').click();
  await expect(button(page, '中庭へ')).toBeVisible();
});

test('閉じたリンク欄にエラーがあれば保存時に開いて修正できる', async ({ page }) => {
  await button(page, '編集').click();
  await button(page, '礼拝席').click();
  const options = page.getByText('リンク・外観');
  const link = page.getByLabel('リンク', { exact: true });
  await options.click();
  await link.fill('not-a-url');
  await options.click();
  await button(page, '保存').click();
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport();
  await link.fill('https://example.com/');
  await button(page, '保存').click();
  await expect(page.getByRole('form')).toBeHidden();
});

test('上部バー直下のスポットは名前を下側に表示する', async ({ page }) => {
  await button(page, '編集').click();
  const add = button(page, 'スポットを追加');
  await expect(add).toHaveText('');
  await expect(add).toHaveAttribute('title', 'スポットを追加');
  expect(await add.boundingBox()).toMatchObject({ width: 44, height: 44 });
  await add.click();
  await expect(add).toHaveAttribute('aria-pressed', 'true');
  await expect(add).toHaveText('');
  const tools = await page.locator('.tools').boundingBox();
  await page.mouse.click(tools.x + 60, tools.y + tools.height + 28);
  await page.getByLabel('タイトル').fill('天井');
  await button(page, '保存').click();
  await button(page, 'プレビュー').click();
  const marker = button(page, '天井');
  await marker.hover();
  const tip = page.getByRole('tooltip');
  await expect(tip).toHaveText('天井');
  const rect = await marker.boundingBox();
  expect((await tip.boundingBox()).y).toBeGreaterThan(rect.y + rect.height);
});

test('6pxのドラッグは背景クリックにならず、ピンでは位置を変更する', async ({ page }) => {
  await button(page, '編集').click();
  await button(page, '礼拝席').click();
  await button(page, '位置を調整').click();
  async function drag(x, y) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 6, y);
    await page.mouse.up();
  }
  await drag(300, 250);
  await expect(button(page, '戻す')).toBeDisabled();
  const pin = await button(page, '礼拝席').boundingBox();
  await drag(pin.x + pin.width / 2, pin.y + pin.height / 2);
  await expect(button(page, '戻す')).toBeEnabled();
});

function luminance(rgb) {
  const [r, g, b] = Array.from(rgb, channel => {
    const value = channel / 255;
    return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
  });
  return .2126 * r + .7152 * g + .0722 * b;
}

// Render the actual CSS layers over both extremes, including the gradient highlights.
async function checkGlass(page, fallback) {
  const surfaces = await page.evaluate(fallback => {
    if (fallback) {
      for (const sheet of document.styleSheets) {
        for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
          const rule = sheet.cssRules[i];
          if (rule instanceof CSSSupportsRule && rule.conditionText.includes('backdrop-filter')) sheet.deleteRule(i);
        }
      }
    }
    const samples = document.createElement('div');
    samples.id = 'samples';
    samples.style.cssText = 'position:fixed;top:0;left:0;z-index:10;width:100px';
    document.body.append(samples);
    const glass = ['#detail', '#editor', '#quiz', '#tip', '.waypoint span', '#menu', '#adjust'];
    const controls = ['#move', '#finish', '#end', '#flip', '#title', '#text', '#kind', '#link'];
    return [...glass, ...controls].map(selector => {
      const el = document.querySelector(selector);
      const css = getComputedStyle(el);
      for (const base of ['black', 'white']) {
        const row = samples.appendChild(document.createElement('div'));
        row.style.background = base;
        const layer = row.appendChild(document.createElement('div'));
        layer.style.background = getComputedStyle(el.closest('.glass')).background;
        const sample = layer.appendChild(document.createElement('div'));
        sample.style.height = '10px';
        if (controls.includes(selector)) sample.style.background = css.background;
      }
      const colors = [css.color];
      if (selector === '#detail') colors.push(getComputedStyle(el.querySelector('a')).color);
      return { selector, colors, glass:glass.includes(selector), filter:css.backdropFilter,
        edge:css.borderTopWidth, solid:el.matches('input,textarea,select,.primary'), image:css.backgroundImage };
    });
  }, fallback);
  const pixels = await sharp(await page.locator('#samples').screenshot()).removeAlpha().raw().toBuffer();
  await page.locator('#samples').evaluate(el => el.remove());
  const stride = pixels.length / surfaces.length;
  let minimum = Infinity;
  for (const [i, { selector, colors, glass, filter, edge, solid, image }] of surfaces.entries()) {
    expect(filter.includes('blur('), selector).toBe(glass && !fallback);
    if (glass && !fallback) {
      expect(edge, selector).toBe('1px');
      expect(image, selector).toContain('gradient');
    }
    if (solid) expect(image, selector).toBe('none');
    const row = pixels.subarray(i * stride, (i + 1) * stride);
    expect(row.subarray(0, stride / 2).equals(row.subarray(stride / 2)), selector).toBe(solid || fallback);
    for (const color of colors) {
      const text = luminance(color.match(/\d+/g).map(Number));
      for (let j = 0; j < row.length; j += 3) {
        const bg = luminance(row.subarray(j, j + 3));
        minimum = Math.min(minimum, (Math.max(text, bg) + .05) / (Math.min(text, bg) + .05));
      }
      expect(minimum, selector + ' ' + color).toBeGreaterThanOrEqual(4.5);
    }
  }
  test.info().annotations.push({ type:fallback ? 'fallback contrast' : 'glass contrast', description:minimum.toFixed(2) });
}

for (const theme of ['light', 'dark']) {
  test(`ガラス調の操作部と単色の入力欄は白黒の背景でも読める ${theme}`, async ({ page }) => {
    const capture = state => page.screenshot({ path:path.join(output, 'tour-mock', `${theme}-${state}.png`) });
    if (theme === 'dark') await button(page, 'ダーク表示').click();
    await button(page, 'その他の操作').click();
    await button(page, 'ステンドグラス').hover();
    await capture('menu');
    await button(page, 'ステンドグラス').click();
    await capture('detail');
    await checkGlass(page, false);
    await button(page, '編集').click();
    await button(page, '礼拝席').click();
    await capture('edit');
    await button(page, '位置を調整').click();
    await capture('adjust');
    await button(page, '調整を終了').click();
    await page.getByLabel('種類').selectOption({ label:'クイズ' });
    await page.getByLabel('問題').fill('この部屋は？');
    await button(page, '保存').click();
    await button(page, 'プレビュー').click();
    await button(page, 'この部屋は？').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await page.locator('#quiz').evaluate(el => getComputedStyle(el, '::backdrop').backdropFilter)).toBe('none');
    await capture('quiz');
    await button(page, '閉じる').click();
    await button(page, 'ステンドグラス').click();
    await checkGlass(page, true);
    await capture('fallback');
    await button(page, '解説を閉じる').click();
  });
}

test.describe('小型マーカー', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('解説・クイズ・移動の円は32pxで、44pxの透明な端もタップできる', async ({ page }) => {
    async function tapEdge(name) {
      const marker = button(page, name);
      const circle = await marker.locator('b').boundingBox();
      expect([circle.width, circle.height]).toEqual([32, 32]);
      const hit = await marker.boundingBox();
      expect(hit.width).toBeGreaterThanOrEqual(44);
      expect(hit.height).toBeGreaterThanOrEqual(44);
      // Outside the painted circle, inside the transparent target.
      await page.touchscreen.tap(circle.x + 16, circle.y - 5);
    }

    await tapEdge('ステンドグラス');
    await expect(page.getByRole('complementary')).toBeVisible();
    await button(page, '編集').tap();
    await button(page, '礼拝席').tap();
    await page.getByLabel('種類').selectOption({ label: 'クイズ' });
    await page.getByLabel('問題').fill('この部屋は？');
    await page.getByLabel('答え').fill('チャペル');
    await button(page, '保存').tap();
    await button(page, 'プレビュー').tap();
    await tapEdge('この部屋は？');
    await expect(page.getByRole('dialog')).toBeVisible();
    await button(page, '閉じる').tap();
    await expect(page.locator('#tip')).toBeHidden();
    await tapEdge('回廊へ');
    await expect(page.locator('#place')).toHaveText('回廊');
  });
});
