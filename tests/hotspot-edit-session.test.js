const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');

const expired = '編集権限が確認できません。通常の編集画面を開き直してください。';
function client(respond) {
  const calls = [];
  const context = { Promise, Error, actorKey: 'current', canEdit: true, canManage: true,
    google: { script: {} }, endEditAccess() { context.canEdit = false; context.canManage = false; } };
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
  const end = source.indexOf('function getHotspotEditFailureMessage(', start);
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
