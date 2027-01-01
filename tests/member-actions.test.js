const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { createMemberApp } = require('./helpers/member-app');

const read = ['doGet', 'include', 'getConfig', 'navigateToFolder', 'getSceneThumbnail',
  'getSceneProgressiveImage', 'getSceneTileBatch', 'getImageDeliveryProfile', 'getImageDataUri',
  'getHotspotPhotoDataUri', 'getHotspotAudioData', 'loadHotspots'];
const edit = ['saveHotspot', 'updateHotspot', 'deleteHotspot', 'getAudioVendorBundle'];
const manage = ['getSceneSettings', 'getImageFileProperties', 'updateSceneSettings', 'setHomeScene',
  'reorderScenes', 'prepareSceneThumbnail', 'getHotspotFolderUrlForEdit', 'getHotspotPhotoFolderUrlForEdit',
  'getHotspotAudioFolderUrlForEdit', 'uploadImageToDrive', 'deleteImageFile', 'updateStudentSheetDropdowns',
  'bulkImportStudentSheet', 'importDataFromStudentSheet'];
const rosterActions = ['listMembers', 'previewMemberImport', 'commitMemberImport', 'updateMember',
  'updateGroup', 'listClassroomCourses', 'listClassroomStudents'];
const menu = ['createStudentSheetFromMenu', 'updateStudentSheetDropdownsFromMenu', 'bulkImportStudentSheetFromMenu'];
const setup = ['onOpen', 'setupSheets'];
const student = 'student@example.test';
const seed = { members: [['id', student, '', 'self', false]] };

test('every external GAS function belongs to exactly one access class', () => {
  const { gas } = createMemberApp();
  const names = Object.keys(gas).filter(k => typeof gas[k] === 'function' && !k.endsWith('_'));
  assert.deepEqual(names.sort(), [...read, ...edit, ...manage, ...rosterActions, ...menu, ...setup].sort());
  assert.deepEqual([...vm.runInContext('EDIT_ACTIONS_', gas)].sort(), [...edit, 'loadHotspots'].sort());
  assert.deepEqual([...vm.runInContext('OWNER_ACTIONS_', gas)].sort(), [...manage, 'members.manage', 'classroom.read'].sort());
});

for (const email of [student, '']) {
  test((email ? 'student' : 'anonymous visitor') + ' cannot perform administration or trigger side effects', () => {
    const { gas, session, state, roster, parent } = createMemberApp(seed);
    session.activeEmail = email;
    const payload = { __actor: gas.getEditAccess_().actorKey || 'forged', fileId: 'scene', role: 'owner' };
    const effects = [];
    const spy = new Proxy({}, { get(_, key) { effects.push(key); throw Error('unexpected side effect'); } });
    gas.DriveApp = gas.Classroom = gas.CacheService = gas.UrlFetchApp = gas.Drive.Files = spy;
    gas.SpreadsheetApp.create = parent.insertSheet = () => effects.push('create');
    for (const name of [...manage, ...rosterActions]) {
      assert.throws(() => gas[name](payload), email ? /OWNER_ONLY/ : /IDENTITY_UNAVAILABLE/, name);
      assert.equal(state.locked, false, name);
    }
    state.menu = true;
    for (const name of menu) {
      const result = gas[name]();
      assert.equal(result.success, false, name);
      assert.match(result.error, /OWNER_ONLY|IDENTITY_UNAVAILABLE|EDIT_FORBIDDEN/, name);
    }
    assert.deepEqual(effects, []);
    assert.deepEqual(roster.writes, []);
    assert.ok(state.reads.every(name => ['members', 'groups'].includes(name)));
    assert.equal(state.locked, false);
  });
}

test('a web call cannot invoke installer menu actions even for the owner', () => {
  const { gas, state } = createMemberApp();
  for (const name of menu) assert.equal(gas[name]().success, false, name);
  assert.deepEqual(state.reads, []);
});

for (const method of ['deleteImageFile', 'uploadImageToDrive', 'updateStudentSheetDropdowns', 'setHomeScene',
  'reorderScenes', 'bulkImportStudentSheet', 'importDataFromStudentSheet', 'getHotspotFolderUrlForEdit',
  'getHotspotPhotoFolderUrlForEdit', 'getHotspotAudioFolderUrlForEdit', 'updateSceneSettings', 'prepareSceneThumbnail']) {
  test(method + ' rechecks the owner after waiting for the script lock', () => {
    const { gas, state, session } = createMemberApp(seed);
    const payload = { __actor: gas.getEditAccess_().actorKey, fileId: 'scene' };
    if (method === 'updateSceneSettings') {
      payload.type = '360';
      gas.getEditableSceneContext_ = () => ({ scene: { type: '360' } });
    }
    if (method === 'prepareSceneThumbnail') {
      gas.getReadableImageContext_ = fileId => ({ fileId });
      gas.Drive.Files = { get: () => ({ md5Checksum: 'a'.repeat(32), thumbnailLink: 'https://lh3.googleusercontent.com/image=s220' }) };
      gas.getSceneThumbnailFolder_ = create => { assert.equal(create, false); return null; };
      gas.ScriptApp.getOAuthToken = () => 'fixture';
      gas.readJpegDimensions_ = () => ({ width: 320, height: 160 });
      gas.UrlFetchApp = { fetch: () => ({
        getResponseCode: () => 200, getBlob: () => ({ getBytes: () => [1], getContentType: () => 'image/jpeg' })
      }) };
    }
    state.onLock = () => { session.activeEmail = student; };
    assert.throws(() => gas[method](payload), /ACCOUNT_CHANGED/);
    assert.equal(state.locked, false);
    assert.ok(state.reads.every(name => ['members', 'groups'].includes(name)));
  });
}

test('bulk imports write literal labels and descriptions, with a fresh ID and no student ownership', () => {
  const { gas, parent, state } = createMemberApp(seed);
  const payload = { __actor: gas.getEditAccess_().actorKey };
  const rows = [];
  const flushed = [];
  gas.SpreadsheetApp.flush = () => flushed.push([state.locked, rows.length]);
  const studentSheet = { getLastRow: () => 2, getRange: () => ({
    getValues: () => [['', 'Scene', ' =members!B2', '=groups!B2', '', '', '', '']],
    setValues(status) { assert.equal(status[0][0], '済'); }
  }) };
  gas.getStudentSheetContext_ = () => ({ sheet: studentSheet });
  gas.getAppConfig_ = () => ({ IMAGE_DRIVE_URL: 'folder' });
  gas.extractDriveFolderId_ = () => 'folder';
  gas.getConfigFromFolder_ = () => ({ images: [{ name: 'Scene', id: 's' }] });
  gas.Utilities.formatDate = gas.Session.getScriptTimeZone = () => '';
  const getSheet = parent.getSheetByName;
  parent.getSheetByName = name => name === 'info' ? {
    getLastRow: () => 1, getRange: () => ({ setValues(values) { rows.push(...values); } })
  } : getSheet(name);
  gas.ensureInfoSheetSchema_ = () => {};
  assert.equal(gas.bulkImportStudentSheet(payload).count, 1);
  assert.deepEqual(flushed.at(-1), [true, 1]);
  assert.equal(rows[0][2], "'=members!B2");
  assert.equal(rows[0][3], "'=groups!B2");
  assert.equal(rows[0].length, 14);
  assert.match(rows[0][12], /^[a-f0-9-]{36}$/);
  assert.ok(!state.reads.includes('hotspotOwners'));
});

test('stopped, switched and anonymous sessions cannot write from an open editor tab', () => {
  const { gas, session, roster, state } = createMemberApp(seed);
  session.activeEmail = student;
  const payload = { __actor: gas.getEditAccess_().actorKey, id: 'spot', fileId: 'scene', label: 'Draft', pitch: 0, yaw: 0 };
  roster.getSheetByName('members').getRange(2, 5).setValue(true);
  roster.writes.length = 0;
  const effects = [];
  gas.DriveApp = new Proxy({}, { get(_, name) { effects.push(name); throw Error('not authorized'); } });
  for (const [email, code] of [[student, /EDIT_FORBIDDEN/], ['other@example.test', /ACCOUNT_CHANGED/], ['', /IDENTITY_UNAVAILABLE/]]) {
    session.activeEmail = email;
    for (const name of ['saveHotspot', 'updateHotspot', 'deleteHotspot']) {
      assert.throws(() => gas[name](payload, 'spot'), code, name);
      assert.equal(state.locked, false);
    }
  }
  assert.deepEqual(effects, []);
  assert.deepEqual(roster.writes, []);
  assert.ok(!state.reads.includes('info') && !state.reads.includes('hotspotOwners'));
});

test('config and shared folder cache never contain edit capabilities or legacy URL parameters', () => {
  const { gas, state } = createMemberApp(seed);
  const put = [];
  gas.getAppConfig_ = () => ({
    IMAGE_DRIVE_URL: 'folder', EDIT_KEY: 'legacy', WEB_APP_URL: 'https://site.test/exec?__actor=private&editKey=legacy#secret'
  });
  gas.extractDriveFolderId_ = () => 'folder';
  gas.syncDriveFolderToScenes_ = () => ({ images: [{ id: 'scene', name: 'Scene' }] });
  gas.CacheService = { getScriptCache: () => ({ get: () => null, put: (...args) => put.push(args) }) };
  const config = gas.getConfig('edit', true);
  assert.equal(config.execUrl, 'https://site.test/exec');
  assert.equal(put.length, 1);
  assert.doesNotMatch(JSON.stringify([config, put]), /@example|private|legacy|secret|actor|member|canEdit|canManage/i);
  assert.deepEqual(state.reads, []);
});

function deleteFixture(rows, pruneFails = false) {
  const { gas, state, parent } = createMemberApp(seed);
  const effects = [];
  const payload = { __actor: gas.getEditAccess_().actorKey, fileId: 'scene' };
  const getSheet = parent.getSheetByName;
  parent.getSheetByName = name => name === 'info' ? {
    getLastRow: () => rows.length + 1,
    getRange: (y, x, height, width) => ({ getValues: () => rows.slice(y - 2, y - 2 + height)
      .map(row => row.slice(x - 1, x - 1 + width)) }),
    deleteRows(y) { rows.splice(y - 2, 1); effects.push('delete'); }
  } : getSheet(name);
  gas.getEditableSceneContext_ = fileId => ({
    fileId, parentFolderIds: [], file: { setTrashed() { effects.push('trash'); } }
  });
  gas.hasReadableInfoSheetSchema_ = () => true;
  gas.ensureInfoSheetSchema_ = () => {};
  gas.pruneHotspotOwners_ = ss => {
    effects.push([state.locked, ss === parent, rows.length]);
    if (pruneFails) throw Error('transient');
  };
  gas.cleanupOrphanedHotspotPhoto_ = () => effects.push('photo');
  gas.cleanupOrphanedHotspotAudio_ = () => effects.push('audio');
  gas.deleteSceneRowsForFileId_ = () => 1;
  gas.invalidateFolderListCaches_ = () => true;
  const result = gas.deleteImageFile(payload);
  assert.equal(state.locked, false);
  return { effects, result };
}

const spot = ['', 'scene', 'Title', '', '', 0, 0, '', '', '', 'photo', '', 'id', 'audio'];
for (const fail of [true, false]) {
  test('image deletion prunes after info deletion under lock, prune failure = ' + fail, () => {
    const { effects, result } = deleteFixture([[...spot]], fail);
    assert.equal(result.success, true);
    assert.equal(result.partialSuccess, fail);
    assert.deepEqual(effects, ['trash', 'delete', [true, true, 0], ...(fail ? [] : ['photo', 'audio'])]);
    if (fail) {
      assert.match(result.warning, /所有者/);
      assert.doesNotMatch(result.warning, /整理を再実行/);
    }
  });
}

test('an ambiguous ID must be disowned before image or info deletion can proceed', () => {
  const other = [...spot];
  other[1] = 'other';
  const { effects, result } = deleteFixture([[...spot], other], true);
  assert.equal(result.success, false);
  assert.deepEqual(effects, [[true, true, 2]]);
});
