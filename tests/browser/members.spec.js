const { openJapaneseTour } = require('./language');
const { test, expect } = require('@playwright/test');
const { startHarnessServer } = require('./harness-server');
const { createMemberApp, installer } = require('../helpers/member-app');
const { createClassroom } = require('../helpers/access-fixtures');

let server;
test.beforeAll(async () => { server = await startHarnessServer(); });
test.afterAll(async () => { await server?.close(); });
test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => window.__HARNESS_ERRORS__)).toEqual([]);
});

const button = (parent, name) => parent.getByRole('button', { name, exact: true });
const calls = (page, name) => page.evaluate(method =>
  window.__HARNESS_CALLS__.filter(call => call.method === method).map(call => call.args[0]), name);

async function tour(page, query = 'mode=edit') {
  await openJapaneseTour(page, '/?' + query);
  await page.waitForFunction(() => document.body.dataset.harnessReady === 'true');
}

async function openPanel(page) {
  await button(page, 'その他の操作').click();
  await page.getByRole('menuitem', { name: 'メンバー管理' }).click();
  const panel = page.getByRole('dialog', { name: 'メンバー管理' });
  await expect(button(panel, 'Classroomから追加')).toBeVisible();
  return panel;
}

async function manage(page) {
  await tour(page);
  await page.locator('#mode-toggle').click();
  return openPanel(page);
}

async function students(panel) {
  await button(panel, 'Classroomから追加').click();
  await button(panel, '地理 · 1組').click();
  await expect(panel.getByRole('checkbox')).toHaveCount(36);
}

async function paste(panel, text) {
  await button(panel, 'メールで追加').click();
  await panel.getByLabel('メールアドレス').fill(text);
  await button(panel, '班と範囲へ').click();
}

test('distributed GAS refuses changed candidates and blocks the old editor tab after a UI stop', async ({ page }) => {
  const { gas, session, roster } = createMemberApp();
  const profile = { name: { fullName: '合成生徒' }, emailAddress: 'first@example.test' };
  gas.Classroom = createClassroom({
    courses: { '': { courses: [{ id: 'class', name: '地理' }] } },
    students: { class: { '': { students: [
      { userId: 'pupil', profile },
      { userId: 'excluded', profile: { emailAddress: '-excluded@example.test' } }
    ] } } }
  });
  const methods = ['listMembers', 'listClassroomCourses', 'listClassroomStudents',
    'previewMemberImport', 'commitMemberImport', 'updateMember'];
  for (const method of methods) {
    expect(typeof gas[method], method).toBe('function');
    await page.exposeFunction('rpc_' + method, payload => gas[method](payload));
  }
  await tour(page);
  await page.evaluate(({ methods, marker }) => {
    actorKey = marker;
    for (const name of methods) window.__HARNESS_BEHAVIOR__[name] = window['rpc_' + name];
  }, { methods, marker: gas.getEditAccess_().actorKey });
  await page.locator('#mode-toggle').click();
  const panel = await openPanel(page);
  async function preview() {
    await button(panel, 'Classroomから追加').click();
    await button(panel, '地理').click();
    await expect(panel.getByRole('checkbox', { name: /氏名なし/ })).toBeDisabled();
    await panel.getByLabel('合成生徒').check();
    await button(panel, '班と範囲へ').click();
    await button(panel, '追加内容を確認').click();
    await expect(panel).toContainText('追加予定 1人');
  }
  await preview();
  profile.emailAddress = 'second@example.test';
  await button(panel, '1人を登録').click();
  await expect(panel).toContainText('再確認してください');
  expect(roster.writes).toEqual([]);
  await button(panel, '名簿を再読込').click();
  await preview();
  await button(panel, '1人を登録').click();
  await expect(panel).toContainText('second@example.test');
  expect(roster.writes).toHaveLength(1);
  expect(JSON.stringify(roster.writes)).not.toMatch(/合成生徒|first@example|pupil|class/);
  session.activeEmail = profile.emailAddress;
  const draft = { __actor: gas.getEditAccess_().actorKey };
  expect(gas.requireAction_('saveHotspot', draft).role).toBe('editor');
  session.activeEmail = installer;
  await button(panel, '停止').click();
  await expect(panel).toContainText('個人停止中');
  session.activeEmail = profile.emailAddress;
  expect(() => gas.saveHotspot(draft)).toThrow('EDIT_FORBIDDEN');
  expect(roster.writes).toHaveLength(2);
});

test('select all skips unsupported addresses and explains why they cannot be selected', async ({ page }) => {
  const panel = await manage(page);
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.listClassroomStudents = { response: { students: [
      { id: 's1', name: '選択可', email: 'pupil1@example.test' },
      { id: 's2', name: '選択不可', email: '-student@example.test', unsupported: true }
    ] } };
  });
  await button(panel, 'Classroomから追加').click();
  await button(panel, '地理 · 1組').click();
  const excluded = panel.getByRole('checkbox', { name: /選択不可/ });
  await expect(excluded).toBeDisabled();
  await expect(panel).toContainText('メールアドレスの形式');
  await panel.getByLabel('全選択').check();
  await expect(excluded).not.toBeChecked();
  await expect(panel).toContainText('1人を選択');
  await button(panel, '班と範囲へ').click();
  await button(panel, '追加内容を確認').click();
  await expect(panel).toContainText('追加予定 1人');
  expect((await calls(page, 'previewMemberImport'))[0].students).toEqual([{ id: 's1', email: 'pupil1@example.test' }]);
});

test('owner can select 35 students and register exactly once after confirmation', async ({ page }) => {
  const panel = await manage(page);
  await students(panel);
  await expect(button(panel, '班と範囲へ')).toBeDisabled();
  await panel.getByLabel('全選択').check();
  await expect(panel.getByText('35人を選択')).toBeVisible();
  await button(panel, '班と範囲へ').click();
  await panel.getByLabel('所属する班').selectOption({ label: '青班' });
  await panel.getByLabel('編集範囲').selectOption('group');
  await button(panel, '追加内容を確認').click();
  await expect(panel).toContainText('追加予定 35人');
  await expect(panel).toContainText('自動同期');
  await expect(panel).toContainText('青班');
  await expect(panel).toContainText('同じ班');
  expect(await calls(page, 'commitMemberImport')).toHaveLength(0);
  await page.evaluate(() => { __HARNESS_BEHAVIOR__.commitMemberImport = { delay: 120 }; });
  await button(panel, '35人を登録').evaluate(el => { el.click(); el.click(); });
  await expect(panel).toContainText('35人を登録しました');
  const requests = await calls(page, 'commitMemberImport');
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ __actor: expect.any(String), courseId: 'one',
    groupId: 'blue', scope: 'group', confirmation: expect.any(String) });
  expect(requests[0].students).toHaveLength(35);
  expect(requests[0].students[0]).toEqual({ id: 's1', email: 'pupil1@example.test' });
  await students(panel);
  await panel.getByLabel('全選択').check();
  await button(panel, '班と範囲へ').click();
  await button(panel, '追加内容を確認').click();
  await expect(panel).toContainText('登録済み 35人');
  await expect(button(panel, '0人を登録')).toBeDisabled();
  await button(panel, '取消').click();
  await expect(panel.getByText('pupil1@example.test', { exact: true })).toBeVisible();
  expect(await calls(page, 'commitMemberImport')).toHaveLength(1);
});

test('narrow sheet distinguishes names with individual disclosure, restores focus and tour on Escape', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await tour(page);
  await page.locator('#mode-toggle').click();
  await page.evaluate(() => { viewer.setYaw(63); viewer.setPitch(-11); viewer.setHfov(72); });
  const view = () => page.evaluate(() => [currentFileId, viewer.getYaw(), viewer.getPitch(), viewer.getHfov()]);
  const before = await view();
  const panel = await openPanel(page);
  await students(panel);
  await expect(panel.getByText('佐藤 葵', { exact: true })).toHaveCount(2);
  await expect(panel.getByText('氏名なし')).toBeVisible();
  await expect(panel).toContainText('<b>生徒4</b>');
  await expect(panel.locator('b')).toHaveCount(0);
  await expect(panel.getByText(/@example/)).toHaveCount(0);
  await button(panel, 'メールを表示').nth(1).click();
  await expect(panel.getByText(/@example/)).toHaveText('pupil2@example.test');
  await panel.getByRole('checkbox', { name: '佐藤 葵' }).nth(1).check();
  const box = await panel.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(box.y + box.height).toBeGreaterThanOrEqual(555);
  expect(await panel.evaluate(el => [...el.querySelectorAll('*')].some(child =>
    child.clientWidth && child.scrollWidth > child.clientWidth + 1))).toBe(false);
  await button(panel, '班と範囲へ').click();
  await button(panel, '追加内容を確認').click();
  await expect(panel).toContainText('追加予定 1人');
  expect((await calls(page, 'previewMemberImport'))[0].students).toEqual([{ id: 's2', email: 'pupil2@example.test' }]);
  expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage, location.href])))
    .not.toMatch(/@example|佐藤|地理/);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(button(page, 'その他の操作')).toBeFocused();
  expect(await view()).toEqual(before);
  await expect(page.locator('#members-panel')).not.toContainText(/地理|@example|佐藤/);
  expect(await calls(page, 'commitMemberImport')).toHaveLength(0);
});

for (const query of ['mode=public', 'mode=edit&role=viewer', 'mode=edit&role=editor', 'mode=edit']) {
  test('no roster read or management in preview or without access ' + query, async ({ page }) => {
    await tour(page, query);
    if (query.endsWith('editor')) {
      await page.locator('#mode-toggle').click();
      await expect(page.locator('body')).toHaveClass(/edit-mode-active/);
    }
    await expect(page.locator('#members-open')).toBeHidden();
    expect(await page.locator('#members-open').evaluate(el => el.hidden)).toBe(true);
    await page.evaluate(() => openMembersPanel());
    await expect(page.locator('#members-panel')).toBeHidden();
    expect(await calls(page, 'listMembers')).toHaveLength(0);
    expect(await calls(page, 'listClassroomCourses')).toHaveLength(0);
  });
}

test('unavailable Classroom offers paste, previews exclusions and defaults to self', async ({ page }) => {
  const panel = await manage(page);
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.listClassroomCourses = { outcome: 'failure', message: 'Error: CLASSROOM_UNAVAILABLE' };
  });
  await button(panel, 'Classroomから追加').click();
  await expect(panel).toContainText('メールアドレス');
  await paste(panel, 'new@example.test, old@example.test\nNEW@example.test\n<x>');
  await expect(panel.getByLabel('編集範囲')).toHaveValue('self');
  await button(panel, '追加内容を確認').click();
  for (const message of ['追加予定 1人', '登録済み 1人', '重複 1件', '無効 1件']) {
    await expect(panel).toContainText(message);
  }
  await button(panel, '1人を登録').click();
  await expect(panel).toContainText('1人を登録しました');
  await expect(panel.getByText('new@example.test', { exact: true })).toBeVisible();
  expect((await calls(page, 'commitMemberImport'))[0]).toMatchObject({ scope: 'self', groupId: '' });
});

test('group name feedback prevents ambiguous or invalid submissions', async ({ page }) => {
  const panel = await manage(page);
  const input = panel.getByLabel('新しい班名');
  const create = button(panel, '班を作成');
  for (const name of ['1班\tA', '=式', ' 青班 ']) {
    await input.fill(name);
    expect(await create.isDisabled(), name).toBe(true);
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(input).toHaveAccessibleDescription(/.+/);
  }
  await input.fill('新しい赤班');
  await expect(create).toBeEnabled();
  await expect(input).not.toHaveAttribute('aria-invalid', 'true');
  expect(await calls(page, 'updateGroup')).toHaveLength(0);
});

for (const width of [320, 390]) {
  test('access warning uses the available mobile width at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 568 });
    await tour(page, 'mode=edit&role=viewer');
    const warning = page.locator('#edit-access-warning');
    await expect(warning).toBeVisible();
    const box = await warning.boundingBox();
    expect(box.width).toBeGreaterThanOrEqual(width - 48);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  });
}

test('access warning stays centered across the tablet breakpoint and desktop width cap', async ({ page }) => {
  await tour(page, 'mode=edit&role=viewer');
  const warning = page.locator('#edit-access-warning');
  await expect(warning).toBeVisible();
  for (const width of [700, 701, 735, 768, 769, 791, 792, 793, 1360]) {
    await page.setViewportSize({ width, height: 768 });
    const box = await warning.boundingBox();
    expect.soft(box.width, String(width)).toBe(Math.min(width - 32, 760));
    expect.soft(box.x + box.width / 2, String(width)).toBeCloseTo(width / 2);
  }
});

test('view-only notice keeps margins on both sides of narrow screens', async ({ page }) => {
  await tour(page, '');
  const notice = page.locator('#view-only-notice');
  await expect(notice).toBeVisible();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 568 });
    const box = await notice.boundingBox();
    expect.soft(box.x, String(width)).toBeGreaterThanOrEqual(16);
    expect.soft(box.x + box.width, String(width)).toBeLessThanOrEqual(width - 16);
  }
});

test('group creation, transfer, scope and independent suspensions use current revisions', async ({ page }) => {
  const panel = await manage(page);
  await panel.getByLabel('新しい班名').fill('<em>赤班</em>');
  await button(panel, '班を作成').click();
  await expect(panel).toContainText('<em>赤班</em>');
  await expect(panel.locator('em')).toHaveCount(0);
  await button(panel, '設定').click();
  await panel.getByLabel('所属する班').selectOption({ label: '<em>赤班</em>' });
  await panel.getByLabel('編集範囲').selectOption('all');
  await button(panel, '変更を保存').click();
  const row = panel.locator('.member-row').filter({ hasText: 'old@example.test' });
  const group = panel.locator('.member-row').filter({ hasText: '赤班' }).filter({ hasNotText: '@' });
  await expect(row).toContainText('赤班');
  await expect(row).toContainText('全員');
  await button(row, '停止').click();
  await button(group, '停止').click();
  await expect(row).toContainText('班停止中');
  await button(group, '再開').click();
  await expect(row).toContainText('個人停止中');
  await expect(row).not.toContainText('班停止中');
  await button(row, '再開').click();
  await expect(row).not.toContainText('停止中');
  expect((await calls(page, 'updateMember')).map(r => r.disabled)).toEqual([undefined, true, false]);
});

for (const message of ['ROSTER_CHANGED', 'transport failure']) {
  test('failed commit requires roster reload and never retries ' + message, async ({ page }) => {
    const panel = await manage(page);
    await paste(panel, 'new@example.test');
    await button(panel, '追加内容を確認').click();
    await page.evaluate(error => { __HARNESS_BEHAVIOR__.commitMemberImport = { outcome: 'failure', message: error }; }, message);
    await button(panel, '1人を登録').click();
    await expect(panel).toContainText(/再確認|確認できません/);
    await expect(button(panel, '1人を登録')).toHaveCount(0);
    await button(panel, '名簿を再読込').click();
    await expect(button(panel, 'メールで追加')).toBeVisible();
    expect(await calls(page, 'listMembers')).toHaveLength(2);
    expect(await calls(page, 'commitMemberImport')).toHaveLength(1);
  });
}

test('closed or superseded panel ignores delayed classroom results', async ({ page }) => {
  const panel = await manage(page);
  await button(panel, 'Classroomから追加').click();
  await page.evaluate(() => { __HARNESS_BEHAVIOR__.listClassroomStudents = { delay: 350 }; });
  await button(panel, '地理 · 1組').click();
  await button(panel, 'メンバー管理を閉じる').click();
  await openPanel(page);
  await page.waitForFunction(() => __HARNESS_CALLS__.some(c => c.method === 'listClassroomStudents' && c.completedAt));
  await expect(panel).not.toContainText('佐藤');
  await expect(button(panel, 'メールで追加')).toBeVisible();
  expect(await calls(page, 'commitMemberImport')).toHaveLength(0);
});

test('account switch during preview discards roster, input and candidates', async ({ page }) => {
  const panel = await manage(page);
  await students(panel);
  await panel.getByLabel('全選択').check();
  await button(panel, '班と範囲へ').click();
  await page.evaluate(() => {
    __HARNESS_BEHAVIOR__.previewMemberImport = { outcome: 'failure', message: 'ACCOUNT_CHANGED' };
  });
  await button(panel, '追加内容を確認').click();
  await expect(panel).toBeHidden();
  await expect(page.locator('#members-open')).toBeHidden();
  await expect(page.locator('#members-panel')).not.toContainText(/地理|@example|佐藤/);
  expect(await calls(page, 'commitMemberImport')).toHaveLength(0);
});

test('empty section and cancellation of a nonempty preview do not enroll anyone', async ({ page }) => {
  const panel = await manage(page);
  await button(panel, 'Classroomから追加').click();
  await button(panel, '地理 · 2組').click();
  await expect(panel).toContainText('生徒はいません');
  await expect(button(panel, '班と範囲へ')).toBeDisabled();
  await button(panel, '取消').click();
  await students(panel);
  await panel.getByLabel('全選択').check();
  await panel.getByLabel('全選択').uncheck();
  await expect(button(panel, '班と範囲へ')).toBeDisabled();
  await panel.getByLabel('氏名なし').check();
  await button(panel, '班と範囲へ').click();
  await button(panel, '追加内容を確認').click();
  await expect(button(panel, '1人を登録')).toBeEnabled();
  await button(panel, '取消').click();
  await expect(panel).not.toContainText(/佐藤|地理|pupil3/);
  expect(await calls(page, 'commitMemberImport')).toHaveLength(0);
});

test('leaving edit mode destroys the panel even while candidates are on screen', async ({ page }) => {
  const panel = await manage(page);
  await students(panel);
  await page.evaluate(() => toggleMode());
  await expect(panel).toBeHidden();
  await expect(page.locator('#members-panel')).not.toContainText(/地理|@example|佐藤/);
  expect(await calls(page, 'commitMemberImport')).toHaveLength(0);
});

test('incomplete save response offers a fresh list without retrying the write', async ({ page }) => {
  const panel = await manage(page);
  await page.evaluate(() => { __HARNESS_BEHAVIOR__.updateMember = { response: {} }; });
  await button(panel.locator('.member-row').filter({ hasText: 'old@example.test' }), '停止').click();
  await expect(panel).toContainText('保存結果を確認できません');
  await button(panel, '名簿を再読込').click();
  await expect(panel).toContainText('old@example.test');
  expect(await calls(page, 'updateMember')).toHaveLength(1);
});
