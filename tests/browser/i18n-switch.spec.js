const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');
const { openTour } = require('./language');

let server;
test.beforeAll(async () => { server = await startHarnessServer(); });
test.afterAll(async () => { await server?.close(); });

const labels = {
  en: { more: 'More actions', language: 'Language', cancel: 'Cancel', close: 'Close', save: 'Save' },
  ja: { more: 'その他の操作', language: '言語', cancel: 'キャンセル', close: '閉じる', save: '保存' }
};

function unavailableBindings() {
  const fields = ['data-i18n', 'data-i18n-title', 'data-i18n-aria-label', 'data-i18n-placeholder', 'data-i18n-alt'];
  const messages = I18n.language === 'ja' ? __I18N__.pack.messages : __I18N__.en;
  const missing = [];
  for (const element of document.querySelectorAll(fields.map(name => '[' + name + ']').join(','))) {
    if (!canEdit && element.closest('[data-i18n-scope="edit"]')) continue;
    if (!canManage && element.closest('[data-i18n-scope="manage"]')) continue;
    for (const name of fields) {
      const id = element.getAttribute(name);
      if (id !== null && !Object.hasOwn(messages, id)) {
        missing.push([element.id || element.tagName, name.replace('data-i18n-', ''), id].join(' '));
      }
    }
  }
  return missing;
}

test('the public scope catches misplaced management labels without scanning the owner panel', async ({ page }) => {
  await openTour(page, '/?mode=public', { pack: 'ja' });
  await expect(page.locator('body')).toHaveAttribute('data-harness-ready', 'true');
  await page.evaluate(() => {
    const owner = document.createElement('section');
    owner.dataset.i18nScope = 'manage';
    const label = document.createElement('span');
    label.dataset.i18n = 'edit.manage.members';
    owner.append(label);
    document.body.append(owner);
    document.getElementById('language-trigger').setAttribute('data-i18n-title', 'edit.manage.members');
  });
  expect(await page.evaluate(unavailableBindings)).toEqual(['language-trigger title edit.manage.members']);
});

test('an English-only tour ignores a saved Japanese preference', async ({ page }) => {
  await openTour(page, '/?mode=public', { pack: 'none', language: 'ja' });
  await expect(page.locator('body')).toHaveAttribute('data-harness-ready', 'true');
  expect(await page.evaluate(() => localStorage.getItem('hemisphere.language'))).toBe('ja');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#language-select')).toHaveCount(0);
});

for (const mode of ['public', 'edit&role=editor', 'edit']) {
  test(mode + ' menu switches visible text, title and accessible names together', async ({ page }) => {
    await openTour(page, '/?mode=' + mode, { pack: 'ja', language: 'ja' });
    await expect(page.locator('body')).toHaveAttribute('data-harness-ready', 'true');
    await expect(page.locator('html')).toHaveAttribute('lang', 'ja');
    const owner = mode === 'edit';
    if (owner) await page.locator('#mode-toggle').click();
    const trigger = page.locator(owner ? '#bulk-input-trigger' : '#language-trigger');
    await trigger.click();
    const select = page.locator('#language-select');
    await expect(select).toHaveValue('ja');
    await expect(page.locator('#scene-place')).toHaveText('中庭パノラマ');
    for (const code of ['ja', 'en', 'ja']) {
      if (code !== await select.inputValue()) await select.selectOption(code);
      const { more, language } = labels[code];
      await expect(page.locator('html')).toHaveAttribute('lang', code);
      await expect(page.getByRole('button', { name: more, exact: true })).toBeVisible();
      await expect(trigger).toHaveAttribute('title', more);
      await expect(trigger).toHaveAccessibleName(more);
      await expect(page.locator('#language-control span')).toHaveText(language);
      await expect(page.locator('#language-control span')).toBeVisible();
      await expect(page.locator('#scene-place')).toHaveText('中庭パノラマ');
      await expect(page.getByRole('combobox', { name: language, exact: true })).toBeVisible();
      await expect(select).toHaveValue(code);
      expect(await page.evaluate(unavailableBindings)).toEqual([]);
      if (owner) await expect(page.getByRole('menu', { name: more, exact: true })).toBeVisible();
    }
    expect(await page.evaluate(() => __HARNESS_ERRORS__)).toEqual([]);
  });
}

test('missing IDs, arguments and a stale accessible name are distinguishable from user input', async ({ page }) => {
  await openTour(page, '/?mode=public', { pack: 'ja', language: 'en' });
  await expect(page.locator('body')).toHaveAttribute('data-harness-ready', 'true');
  const missing = await page.evaluate(expected => {
    const control = document.createElement('button');
    control.dataset.i18n = 'common.cancel';
    control.setAttribute('data-i18n-aria-label', 'common.close');
    control.setAttribute('data-i18n-title', 'common.save');
    const field = document.createElement('input');
    field.value = '日本語 {name} $&';
    field.setAttribute('data-i18n-placeholder', 'common.save');
    const photo = document.createElement('img');
    photo.setAttribute('data-i18n-alt', 'common.close');
    document.body.append(control, field, photo);
    let params = { count: 2 };
    showToast(() => I18n.t('view.sceneCount', params), 'success');
    I18n.apply();
    const audit = code => {
      const { cancel, close, save } = expected[code];
      return [
        ['text', control.textContent, cancel], ['title', control.title, save],
        ['aria-label', control.getAttribute('aria-label'), close],
        ['placeholder', field.placeholder, save], ['alt', photo.alt, close],
        ['count', document.getElementById('toast-msg').textContent, code === 'ja' ? '2件' : '2 scenes'],
        ['value', field.value, '日本語 {name} $&']
      ].filter(([, actual, wanted]) => actual !== wanted).map(([name]) => name);
    };
    const before = audit('en');
    params = {};
    photo.setAttribute('data-i18n-alt', 'view.missing');
    control.removeAttribute('data-i18n-aria-label');
    I18n.setLanguage('ja');
    const broken = audit('ja');
    params.count = 2;
    photo.setAttribute('data-i18n-alt', 'common.close');
    control.setAttribute('data-i18n-aria-label', 'common.close');
    I18n.apply();
    return [before, broken, audit('ja')];
  }, labels);
  expect(missing).toEqual([[], ['aria-label', 'alt', 'count'], []]);
  await expect(page.getByRole('button', { name: '閉じる', exact: true }).filter({ hasText: 'キャンセル' })).toBeVisible();
});
