const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');
const { createMemberApp } = require('./helpers/member-app');
const { createI18n } = require('./helpers/i18n');

const expired = '編集権限が確認できません。通常の編集画面を開き直してください。';
function client(respond) {
  const calls = [];
  const context = { Promise, Error, actorKey: 'current', canEdit: true, canManage: true,
    document: { documentElement: { lang: 'en' } },
    google: { script: {} }, endEditAccess() { context.canEdit = false; context.canManage = false; } };
  context.I18n = createI18n('en', context.document.documentElement);
  // GAS runners return a new configurable runner; model the callback chain, not the application.
  Object.defineProperty(context.google.script, 'run', { get() {
    let success, failure;
    const proxy = new Proxy({}, { get(target, method) {
      if (method === 'withSuccessHandler') return callback => { success = callback; return proxy; };
      if (method === 'withFailureHandler') return callback => { failure = callback; return proxy; };
      return (...args) => {
        calls.push({ method, args });
        Promise.resolve().then(() => respond(method, args, calls)).then(success, failure);
      };
    } });
    return proxy;
  } });
  const source = fs.readFileSync(require.resolve('../app.html'), 'utf8');
  const start = source.indexOf('function runEditRequest(');
  const end = source.indexOf('function canEditHotspot(', start);
  vm.runInNewContext(source.slice(start, end), context);
  return { context, calls };
}


test('one call preserves photo, audio and update ID and overwrites an untrusted actor', async () => {
  for (const method of ['saveHotspot', 'updateHotspot', 'getAudioVendorBundle']) {
    const { context, calls } = client(() => ({ success: true }));
    const payload = { __actor: 'forged', label: 'draft', photoUpload: { base64: 'photo' }, audioUpload: { base64: 'audio' } };
    const result = await context.runEditRequest(method, payload, ['spot-id']);
    assert.equal(result.success, true);
    assert.deepEqual(calls.map(call => call.method), [method]);
    assert.deepEqual({ ...calls[0].args[0] }, { ...payload, __actor: 'current' });
    assert.equal(calls[0].args[1], 'spot-id');
    assert.equal(payload.__actor, 'forged');
  }
});

test('ambiguous network failures and server-side save failures are never replayed', async () => {
  const failed = client(() => { throw new Error('network failed'); });
  await assert.rejects(failed.context.runEditRequest('saveHotspot', {}), /network failed/);
  assert.equal(failed.calls.length, 1);
  const returned = client(() => ({ success: false, error: expired }));
  assert.equal((await returned.context.runEditRequest('saveHotspot', {})).success, false);
  assert.equal(returned.calls.length, 1);
});

for (const code of ['ACCOUNT_CHANGED', 'IDENTITY_UNAVAILABLE', 'EDIT_FORBIDDEN', 'OWNER_ONLY',
  'ACCESS_CHECK_FAILED', 'HOTSPOT_UNAVAILABLE', 'ROSTER_CHANGED', 'CLASSROOM_UNAVAILABLE']) {
  test(code + ' takes precedence over localized text across a language change without replay', async () => {
    const closes = ['ACCOUNT_CHANGED', 'IDENTITY_UNAVAILABLE', 'EDIT_FORBIDDEN', 'OWNER_ONLY'].includes(code);
    for (const transport of ['resolved', 'rejected']) {
      const { context, calls } = client(() => {
        if (transport === 'resolved') return { success: false, errorCode: code, error: '処理できませんでした' };
        throw Object.assign(Error('Request failed'), { errorCode: code });
      });
      const pending = context.runEditRequest('commitMemberImport', { emails: ['a@example.test'], groupId: 'blue' });
      context.I18n.setLanguage('ja');
      assert.equal(context.document.documentElement.lang, 'ja');
      await assert.rejects(pending, { code });
      assert.equal(context.canEdit, !closes);
      assert.equal(context.canManage, !closes);
      assert.equal(context.pendingEditWrites, 0);
      assert.equal(calls.length, 1);
      assert.deepEqual({ ...calls[0].args[0] }, { emails: ['a@example.test'], groupId: 'blue', __actor: 'current' });
    }
  });
}

test('translated prose and embedded tokens are not authorization signals', async () => {
  const { context, calls } = client(() => { throw Error('File EDIT_FORBIDDEN was not found'); });
  await assert.rejects(context.runEditRequest('saveHotspot', {}), /File EDIT_FORBIDDEN/);
  assert.equal(context.canEdit, true);
  assert.equal(context.getHotspotEditFailureMessage(Error(expired)),
    context.getHotspotEditFailureMessage(Error('No edit permission')));
  assert.notEqual(context.getHotspotEditFailureMessage({ code: 'EDIT_FORBIDDEN' }),
    context.getHotspotEditFailureMessage(Error('network')));
  assert.equal(calls.length, 1);
});

test('a successful response with a message matching a code does not revoke the current actor', async () => {
  const result = { success: true, message: 'EDIT_FORBIDDEN' };
  const { context, calls } = client(() => result);
  assert.equal(await context.runEditRequest('saveHotspot', {}), result);
  assert.equal(context.canEdit, true);
  assert.equal(context.pendingEditWrites, 0);
  assert.equal(calls.length, 1);
});

test('an unclassified failure asks to check the outcome before resubmitting, without claiming a closed draft survives', () => {
  const { context } = client();
  context.I18n.setLanguage('ja');
  for (const error of [Error('connection lost'), Error(expired)]) {
    const message = context.getHotspotEditFailureMessage(error, true);
    assert.match(message, /保存結果/);
    assert.match(message, /編集権限/);
    assert.doesNotMatch(message, /入力内容は保持|再度お試し/);
  }
});

for (const change of ['suspended', 'switched']) {
  test('a ' + change + ' account cannot write after a language change or trigger a retry', async () => {
    const email = 'a@example.test';
    const { gas, roster, session } = createMemberApp({ members: [['id', email, '', 'self', false]] });
    session.activeEmail = email;
    const { context, calls } = client((method, args) => gas[method](...args));
    context.actorKey = gas.getEditAccess_().actorKey;
    context.canManage = false;
    context.I18n.setLanguage('ja');
    if (change === 'suspended') roster.getSheetByName('members').getRange(2, 5).setValue(true);
    else session.activeEmail = 'other@example.test';
    const writes = roster.writes.length;
    await assert.rejects(context.runEditRequest('saveHotspot', { label: 'draft' }),
      { code: change === 'suspended' ? 'EDIT_FORBIDDEN' : 'ACCOUNT_CHANGED' });
    assert.equal(context.canEdit, false);
    assert.equal(calls.length, 1);
    assert.equal(roster.writes.length, writes);
  });
}

test('switching language while a roster write loses its response never resubmits or loses the committed selection', async () => {
  const { gas, roster } = createMemberApp({ groups: [['blue', '青班', false]] });
  const { context, calls } = client((method, args) => {
    gas[method](...args);
    throw Error('connection lost after write');
  });
  context.actorKey = gas.getEditAccess_().actorKey;
  const selected = { groupId: 'blue', scope: 'group', emails: ['a@example.test'] };
  const { confirmation } = gas.previewMemberImport({ ...selected, __actor: context.actorKey });
  const pending = context.runEditRequest('commitMemberImport', { ...selected, confirmation });
  context.I18n.setLanguage('ja');
  await assert.rejects(pending, /connection lost after write/);
  context.I18n.setLanguage('en');
  assert.equal(calls.length, 1);
  assert.equal(roster.writes.length, 1);
  assert.deepEqual(roster.writes[0].values[0].slice(1), ['a@example.test', 'blue', 'group', false]);
  assert.equal(context.canManage, true);
  assert.equal(context.pendingEditWrites, 0);
});


for (const code of ['ACCOUNT_CHANGED', 'IDENTITY_UNAVAILABLE', 'EDIT_FORBIDDEN', 'OWNER_ONLY']) {
  for (const transport of ['resolved', 'rejected']) {
    test(code + ' in a ' + transport + ' RPC closes editing without replaying or accepting later writes', async () => {
      const { context, calls } = client(() => {
        if (transport === 'resolved') return { success: false, error: code };
        throw new Error('Exception: Error: ' + code);
      });
      await assert.rejects(context.runEditRequest('updateHotspot', {}, ['id']), { message: code, code });
      assert.equal(context.canEdit, false);
      assert.equal(context.canManage, false);
      await assert.rejects(context.runEditRequest('deleteHotspot', {}));
      assert.equal(calls.length, 1);
    });
  }
}

for (const outcome of ['success', 'failure']) {
  test('a late ' + outcome + ' after account loss cannot publish data or resume editing', async () => {
    let settle;
    const wait = new Promise((resolve, reject) => {
      settle = () => outcome === 'success' ? resolve({ data: 'private' }) : reject(Error('network'));
    });
    const { context, calls } = client(method => {
      if (method === 'listMembers') return wait;
      throw Error('ACCOUNT_CHANGED');
    });
    const pending = context.runEditRequest('listMembers', {});
    await assert.rejects(context.runEditRequest('saveHotspot', {}), /ACCOUNT_CHANGED/);
    settle();
    await assert.rejects(pending);
    assert.equal(context.canEdit, false);
    assert.equal(calls.length, 2);
  });
}

test('roster changes, Classroom unavailability, and legacy messages do not trigger reauthentication', async () => {
  for (const message of ['ROSTER_CHANGED', 'CLASSROOM_UNAVAILABLE', expired]) {
    const { context, calls } = client(() => { throw Error(message); });
    await assert.rejects(context.runEditRequest('previewMemberImport', {}), new RegExp(message));
    assert.equal(context.canEdit, true);
    assert.equal(calls.length, 1);
  }
});
