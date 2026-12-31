const assert = require('node:assert/strict');
const test = require('node:test');
const vm = require('node:vm');
const { createMemberApp, installer } = require('./helpers/member-app');

const author = 'author@example.test';
const peer = 'peer@example.test';
const ownerHeader = ['hotspotId', 'memberId', 'groupIdAtCreation'];
const spot = (id, scene = 'a', photo = '', audio = '') =>
  ['date', scene, 'Label', 'Description', '', 1, 2, 'circle', 'blue', 'info', photo, '', id, audio];

function tour({ info = [], owners = [], group = 'red', scope = 'self' } = {}) {
  const app = createMemberApp({
    members: [['author', author, 'red', 'self', false], ['peer', peer, group, scope, false]],
    groups: [['red', 'Red', false], ['blue', 'Blue', false]]
  });
  const { parent, gas, session, roster, state } = app;
  const writes = [];
  function sheet(name, rows) {
    function write(action) {
      assert.equal(state.locked, true);
      writes.push([name, action]);
    }
    return {
      rows,
      getLastRow: () => rows.length,
      getLastColumn: () => Math.max(...rows.map(row => row.length)),
      getRange(row, col, height = 1, width = 1) {
        const values = () => Array.from({ length: height }, (_, i) =>
          Array.from({ length: width }, (_, j) => rows[row + i - 1]?.[col + j - 1] ?? ''));
        return {
          getValues: values,
          getFormulas: () => values().map(line => line.map(v => String(v).startsWith('=') ? v : '')),
          setValues(data) {
            write('set');
            data.forEach((line, i) => (rows[row + i - 1] ??= []).splice(col - 1, width, ...line));
          }
        };
      },
      appendRow(line) { write('append'); rows.push([...line]); },
      deleteRow(row) { write('delete'); rows.splice(row - 1, 1); },
      deleteRows(row, count) { write('delete'); rows.splice(row - 1, count); }
    };
  }
  const sheets = {
    info: sheet('info', [[...vm.runInContext('INFO_HEADERS', gas)], ...info]),
    hotspotOwners: sheet('hotspotOwners', [[...ownerHeader], ...owners])
  };
  const original = parent.getSheetByName;
  parent.getSheetByName = name => original(name) || sheets[name];
  const files = new Map();
  function file(id) {
    const item = { getId: () => id, trashed: false, setTrashed(value) {
      assert.equal(state.locked, true);
      this.trashed = value;
    } };
    files.set(id, item);
    return item;
  }
  gas.getAppConfig_ = () => ({ IMAGE_DRIVE_URL: 'https://drive.google.com/drive/folders/rootfolder12345678901234567890' });
  gas.getEditableSceneContext_ = fileId => {
    if (!['a', 'b'].includes(fileId)) throw new Error('unknown scene');
    return { fileId, rootFolderId: 'root', scene: { type: '360' } };
  };
  gas.getOrExtractNorthOffset_ = () => 42;
  gas.findSceneRowsByFileId_ = () => [];
  gas.Utilities.formatDate = () => 'date';
  session.getScriptTimeZone = () => 'Asia/Tokyo';
  for (const kind of ['Photo', 'Audio']) {
    gas['normalizeHotspot' + kind + 'Upload_'] = data => data;
    gas['createHotspot' + kind + 'File_'] = () => {
      assert.equal(state.locked, true);
      return { file: file(kind + files.size) };
    };
    gas['getManagedHotspot' + kind + 'File_'] = id => files.get(id);
  }
  function login(email = author) {
    session.activeEmail = email;
    return { __actor: gas.getEditAccess_().actorKey, fileId: 'a', label: 'New', pitch: 3, yaw: 4 };
  }
  const members = roster.getSheetByName('members');
  return { ...app, sheets, writes, files, file, login, members, sheet };
}

test('a stale target never revokes an otherwise active editor or writes anything', () => {
  const { gas, login, writes } = tour({ info: [spot('keep')], owners: [['keep', 'author', 'red']] });
  const data = login();
  assert.throws(() => gas.updateHotspot(data, 'gone'), { message: 'HOTSPOT_UNAVAILABLE' });
  assert.throws(() => gas.deleteHotspot({ ...data, id: 'gone' }), { message: 'HOTSPOT_UNAVAILABLE' });
  assert.deepEqual(writes, []);
  assert.deepEqual([...gas.loadHotspots(data).editableIds], ['keep']);
});

test('an empty or missing info sheet does not disclose why an editor cannot change a spot', () => {
  for (const remove of [false, true]) {
    const { gas, login, sheets, writes, files, state } = tour();
    const data = { ...login(), id: 'gone', photoUpload: {} };
    if (remove) delete sheets.info;
    assert.throws(() => gas.updateHotspot(data, 'gone'), { message: 'HOTSPOT_UNAVAILABLE' });
    assert.throws(() => gas.deleteHotspot(data), { message: 'HOTSPOT_UNAVAILABLE' });
    assert.equal(state.locked, false);
    assert.deepEqual(writes, []);
    assert.equal(files.size, 0);
  }
});

test('a transient access failure under the lock is rethrown unchanged without writes', () => {
  for (const action of ['saveHotspot', 'updateHotspot', 'deleteHotspot']) {
    const { gas, login, writes, files, state } = tour({
      info: [spot('one')], owners: [['one', 'author', 'red']]
    });
    const data = { ...login(), id: 'one', photoUpload: {} };
    const failure = new Error('ACCESS_CHECK_FAILED');
    state.onLock = () => { gas.requireAction_ = () => { throw failure; }; };
    assert.throws(() => gas[action](data, 'one'), error => error === failure);
    assert.equal(state.locked, false);
    assert.deepEqual(writes, []);
    assert.equal(files.size, 0);
  }
});

test('scene lookups preserve access errors for editors and public reading stays anonymous', () => {
  const { gas, login, writes } = tour({ info: [spot('one')], owners: [['one', 'author', 'red']] });
  const data = login();
  const failure = new Error('ACCESS_CHECK_FAILED');
  const fail = () => { throw failure; };
  gas.getReadableImageContext_ = fail;
  assert.throws(() => gas.updateHotspot({ ...data, photoId: 'photo' }, 'one'), error => error === failure);
  gas.getOrExtractNorthOffset_ = fail;
  assert.throws(() => gas.loadHotspots(data), error => error === failure);
  assert.equal(gas.loadHotspots('a').hotspots.length, 1);
  gas.getHotspotReadContext_ = fail;
  assert.throws(() => gas.loadHotspots(data), error => error === failure);
  assert.equal(gas.loadHotspots('a').hotspots.length, 0);
  assert.deepEqual(writes, []);
});

test('spot writes flush under lock, with ownership committed first on creation and last on deletion', () => {
  const { gas, login, writes, state } = tour();
  const commits = [];
  gas.SpreadsheetApp.flush = () => {
    if (writes.length) commits.push([state.locked, ...writes.splice(0)]);
  };
  const data = login();
  const saved = gas.saveHotspot(data);
  assert.equal(saved.success, true, saved.error);
  assert.deepEqual(commits, [
    [true, ['hotspotOwners', 'append']],
    [true, ['info', 'append']]
  ]);

  const updated = gas.updateHotspot({ ...data, label: 'Updated' }, saved.id);
  assert.equal(updated.success, true, updated.error);
  assert.deepEqual(commits.at(-1), [true, ['info', 'set']]);

  const deleted = gas.deleteHotspot({ ...data, id: saved.id });
  assert.equal(deleted.success, true, deleted.error);
  assert.deepEqual(commits.slice(-2), [
    [true, ['info', 'delete']],
    [true, ['hotspotOwners', 'delete']]
  ]);
  assert.deepEqual(writes, []);
  assert.equal(state.locked, false);
});

test('server assigns a unique ID and author, protects literals and keeps the 14-column contract', () => {
  const { gas, login, sheets } = tour();
  const data = { ...login(), id: 'forged', memberId: 'owner', groupId: 'blue', role: 'owner',
    label: ' =members!B2', description: '=groups!B2' };
  const saved = gas.saveHotspot(data);
  assert.equal(saved.success, true, saved.error);
  assert.ok(saved.id && saved.id !== data.id);
  assert.deepEqual(sheets.hotspotOwners.rows, [ownerHeader, [saved.id, 'author', 'red']]);
  assert.equal(sheets.info.rows[1].length, 14);
  assert.equal(sheets.info.rows[1][12], saved.id);
  assert.deepEqual(sheets.info.rows[1].slice(2, 4), ["'=members!B2", "'=groups!B2"]);
  assert.equal(saved.hotspot.label, '=members!B2');
  assert.equal(gas.loadHotspots('a').hotspots[0].description, '=groups!B2');
  const moved = gas.updateHotspot({ ...login(), label: '=members!B3', description: '=groups!B3' }, saved.id);
  assert.equal(moved.success, true, moved.error);
  assert.deepEqual(sheets.info.rows[1].slice(2, 4), ["'=members!B3", "'=groups!B3"]);
  assert.equal(moved.hotspot.description, '=groups!B3');
  assert.equal(gas.saveHotspot(login(installer)).success, true);
  assert.deepEqual(sheets.hotspotOwners.rows[2], [sheets.info.rows[2][12], 'owner', '']);
});

test('public reading omits identities and owner/roster reads, editing returns only visible scene IDs', () => {
  const { gas, login, state, session } = tour({
    info: [spot('mine'), spot('other'), spot('elsewhere', 'b'), Object.assign(spot('hidden'), { 5: 999 }), spot('legacy')],
    owners: [['mine', 'author', 'red'], ['other', 'peer', 'red'], ['elsewhere', 'author', 'red'], ['hidden', 'author', 'red']]
  });
  const request = { fileId: 'a', hotspotFileId: 'a', __actor: login().__actor };
  session.activeEmail = '';
  state.reads.length = 0;
  const result = gas.loadHotspots('a');
  assert.deepEqual(Object.keys(result).sort(), ['hotspots', 'northOffset']);
  assert.equal(result.northOffset, 42);
  assert.deepEqual(state.reads, ['info']);
  assert.throws(() => gas.loadHotspots(request), { message: 'IDENTITY_UNAVAILABLE' });
  login();
  const loaded = gas.loadHotspots(request);
  assert.deepEqual([...loaded.editableIds], ['mine']);
  assert.doesNotMatch(JSON.stringify(loaded), /author|peer|memberId|groupId|actorKey/);
  assert.deepEqual([...gas.loadHotspots({ ...request, hotspotFileId: 'b' }).editableIds], []);
  assert.deepEqual([...gas.loadHotspots(login(installer)).editableIds], ['mine', 'other', 'legacy']);
});

test('single-image editing uses the empty storage key and keeps the actual image ID', () => {
  const { gas, login, sheets } = tour();
  const fileId = 'image1234567890123456789012345';
  gas.getAppConfig_ = () => ({ IMAGE_DRIVE_URL: 'https://drive.google.com/file/d/' + fileId + '/view' });
  gas.getReadableImageContext_ = () => ({});
  const data = { ...login(), fileId: '' };
  const saved = gas.saveHotspot(data);
  assert.equal(saved.success, true, saved.error);
  assert.equal(sheets.info.rows[1][1], '');
  const result = gas.loadHotspots({ ...data, fileId, hotspotFileId: '' });
  assert.equal(result.hotspots[0].fileId, fileId);
  assert.deepEqual([...result.editableIds], [saved.id]);
  assert.equal(gas.updateHotspot(data, saved.id).success, true);
  assert.equal(gas.deleteHotspot({ ...data, id: saved.id }).success, true);
  assert.deepEqual(sheets.hotspotOwners.rows, [ownerHeader]);
});

for (const [scope, group, origin, allowed] of [
  ['self', 'red', 'red', false], ['group', 'red', 'red', true], ['group', 'blue', 'red', false],
  ['group', '', '', false], ['group', 'red', 'blue', false], ['all', '', 'red', true]
]) {
  test(`scope ${scope}, group "${group}", created in "${origin}" controls read, move and delete`, () => {
    const { gas, login, sheets, writes, files, members } = tour({
      scope, group, info: [spot('one')], owners: [['one', 'author', origin]]
    });
    if (!group && !origin) members.getRange(2, 3).setValue('');
    const data = { ...login(peer), memberId: 'author', role: 'owner', scope: 'all', id: 'one' };
    assert.deepEqual([...gas.loadHotspots(data).editableIds], allowed ? ['one'] : []);
    if (allowed) {
      assert.equal(gas.updateHotspot(data, 'one').success, true);
      assert.deepEqual(sheets.info.rows[1].slice(5, 7), [3, 4]);
      assert.deepEqual(sheets.hotspotOwners.rows, [ownerHeader, ['one', 'author', origin]]);
      assert.equal(gas.deleteHotspot(data).success, true);
      assert.equal(sheets.info.rows.length, 1);
      assert.deepEqual(sheets.hotspotOwners.rows, [ownerHeader]);
    } else {
      assert.throws(() => gas.updateHotspot({ ...data, photoUpload: {} }, 'one'), { message: 'HOTSPOT_UNAVAILABLE' });
      assert.throws(() => gas.deleteHotspot(data), { message: 'HOTSPOT_UNAVAILABLE' });
      assert.deepEqual(writes, []);
      assert.equal(files.size, 0);
    }
  });
}

test('a transfer ends group access but the creator keeps self access and ownership', () => {
  const { gas, login, members, sheets } = tour({ scope: 'group' });
  const { id } = gas.saveHotspot(login());
  const data = login(peer);
  assert.deepEqual([...gas.loadHotspots(data).editableIds], [id]);
  members.getRange(2, 3).setValue('blue');
  assert.throws(() => gas.updateHotspot(data, id), { message: 'HOTSPOT_UNAVAILABLE' });
  members.getRange(3, 3).setValue('blue');
  assert.throws(() => gas.deleteHotspot({ ...data, id }), { message: 'HOTSPOT_UNAVAILABLE' });
  assert.equal(gas.updateHotspot(login(), id).success, true);
  assert.deepEqual(sheets.hotspotOwners.rows[1], [id, 'author', 'red']);
});

test('all excludes legacy, bulk, unknown, malformed, duplicate, and installer-owned records before schema repair', () => {
  const ids = ['legacy', 'bulk-import', 'unknown', 'bad', 'ambiguous', 'duplicate', 'installer'];
  const { gas, login, writes, files, sheets } = tour({
    scope: 'all', info: [...ids.map(id => spot(id)), spot('duplicate', 'b'), spot('')],
    owners: [['unknown', 'absent', ''], ['bad', 'author', 'invalid'], ['ambiguous', 'author', 'red'],
      ['ambiguous', 'peer', 'red'], ['duplicate', 'peer', 'red'], ['installer', 'owner', '']]
  });
  const data = login(peer);
  assert.deepEqual([...gas.loadHotspots(data).editableIds], []);
  for (const id of ids) {
    assert.throws(() => gas.updateHotspot({ ...data, audioUpload: {} }, id), { message: 'HOTSPOT_UNAVAILABLE' });
    assert.throws(() => gas.deleteHotspot({ ...data, id }), { message: 'HOTSPOT_UNAVAILABLE' });
  }
  assert.deepEqual(writes, []);
  assert.equal(files.size, 0);
  assert.equal(sheets.info.rows.at(-1)[12], '');
  const admin = login(installer);
  for (const id of ids) assert.equal(gas.updateHotspot(admin, id).success, true, id);
  assert.equal(gas.deleteHotspot({ ...admin, id: 'duplicate' }).success, true);
  assert.deepEqual([...gas.loadHotspots({ ...login(peer), fileId: 'b' }).editableIds], []);
});

test('forged scene and ID combinations cannot change another spot or attach its files', () => {
  const { gas, login, writes, files, sheets } = tour({
    info: [spot('mine'), spot('theirs', 'b', 'photo', 'audio')],
    owners: [['mine', 'author', 'red'], ['theirs', 'peer', 'red']]
  });
  const data = login();
  for (const [fileId, id] of [['a', 'theirs'], ['b', 'mine'], ['b', 'theirs']]) {
    assert.throws(() => gas.updateHotspot({ ...data, fileId, id: 'mine', photoUpload: {} }, id), { message: 'HOTSPOT_UNAVAILABLE' });
    assert.throws(() => gas.deleteHotspot({ ...data, fileId, id }), { message: 'HOTSPOT_UNAVAILABLE' });
  }
  for (const attachment of [{ photoId: 'photo' }, { audioId: 'audio' }]) {
    assert.equal(gas.updateHotspot({ ...data, ...attachment }, 'mine').success, false);
    assert.equal(gas.saveHotspot({ ...data, ...attachment }).success, false);
  }
  assert.deepEqual(writes, []);
  assert.equal(files.size, 0);
  assert.deepEqual(sheets.info.rows[2], spot('theirs', 'b', 'photo', 'audio'));
});

for (const [change, code, mutate] of [
  ['account', 'ACCOUNT_CHANGED', app => { app.session.activeEmail = peer; }],
  ['logout', 'IDENTITY_UNAVAILABLE', app => { app.session.activeEmail = ''; }],
  ['member suspension', 'EDIT_FORBIDDEN', app => app.members.getRange(2, 5).setValue(true)],
  ['group suspension', 'EDIT_FORBIDDEN', app => app.roster.getSheetByName('groups').getRange(2, 3).setValue(true)]
]) {
  test('no writes after ' + change + ' while waiting for the lock', () => {
    for (const action of ['saveHotspot', 'updateHotspot', 'deleteHotspot']) {
      const app = tour({ info: [spot('one'), spot('')], owners: [['one', 'author', 'red']] });
      const { gas, login, writes, files, state } = app;
      const request = { ...login(), photoUpload: {}, audioUpload: {}, id: 'one' };
      let locks = 0;
      state.onLock = () => { locks++; mutate(app); };
      assert.throws(() => gas[action](request, 'one'), { message: code });
      assert.equal(locks, 1);
      assert.equal(state.locked, false);
      assert.deepEqual(writes, []);
      assert.equal(files.size, 0);
    }
  });
}

test('owner changes and scope revocation inside the lock override the previously loaded IDs', () => {
  for (const change of ['owner', 'scope']) {
    const { gas, login, state, writes, sheets, members } = tour({
      scope: 'all', info: [spot('one')], owners: [['one', 'author', 'red']]
    });
    const data = login(peer);
    assert.deepEqual([...gas.loadHotspots(data).editableIds], ['one']);
    state.onLock = () => {
      if (change === 'scope') members.getRange(3, 4).setValue('self');
      else sheets.hotspotOwners.rows.pop();
    };
    assert.throws(() => gas.updateHotspot(data, 'one'), { message: 'HOTSPOT_UNAVAILABLE' });
    assert.deepEqual(writes, []);
  }
});

test('missing, malformed and formula owner sheets cannot grant access or trigger uploads', () => {
  for (const corrupt of [
    sheets => { delete sheets.hotspotOwners; },
    sheets => { sheets.hotspotOwners.getRange = () => { throw new Error('private read failed'); }; },
    sheets => { sheets.hotspotOwners.rows[0].push('email'); },
    sheets => { sheets.hotspotOwners.rows[0][1] = 'group'; },
    sheets => { sheets.hotspotOwners.rows[1][1] = '=members!A2'; }
  ]) {
    const { gas, login, sheets, writes, files } = tour({ info: [spot('one')], owners: [['one', 'author', 'red']] });
    corrupt(sheets);
    const data = { ...login(), id: 'one', photoUpload: {} };
    for (const action of ['loadHotspots', 'saveHotspot', 'updateHotspot', 'deleteHotspot']) {
      assert.throws(() => gas[action](data, 'one'), { message: 'ROSTER_CHANGED' });
    }
    assert.equal(gas.loadHotspots('a').hotspots.length, 1);
    assert.deepEqual(writes, []);
    assert.equal(files.size, 0);
  }
});

test('neither old keys nor a missing actor can authorize a write or request editable IDs', () => {
  const { gas, login, writes, files } = tour({ info: [spot('one')], owners: [['one', 'author', 'red']] });
  const data = { ...login(), id: 'one', photoUpload: {} };
  for (const extra of [{ __actor: '' }, { __editToken: 'old' }, { editKey: 'old' }]) {
    for (const action of ['loadHotspots', 'saveHotspot', 'updateHotspot', 'deleteHotspot']) {
      assert.throws(() => gas[action]({ ...data, ...extra }, 'one'), { message: 'EDIT_FORBIDDEN' });
    }
  }
  assert.deepEqual(writes, []);
  assert.equal(files.size, 0);
});

test('a generated ID cannot reuse either a legacy ID or an orphaned owner entry', () => {
  const { gas, login, writes, files } = tour({ info: [spot('legacy')], owners: [['orphan', 'peer', 'red']] });
  for (const id of ['legacy', 'orphan']) {
    gas.Utilities.getUuid = () => id;
    assert.equal(gas.saveHotspot({ ...login(), photoUpload: {} }).success, false);
  }
  assert.deepEqual(writes, []);
  assert.equal(files.size, 0);
});

test('replacing and deleting only trash the final references to managed photos and audio', () => {
  const { gas, login, sheets, files, file } = tour({
    info: [spot('one', 'a', 'photo', 'audio'), spot('two', 'b', 'photo', 'audio')],
    owners: [['one', 'author', 'red'], ['two', 'peer', 'red']]
  });
  const photo = file('photo');
  const audio = file('audio');
  const saved = gas.updateHotspot({ ...login(), photoUpload: {}, audioId: '', audioUpload: {} }, 'one');
  assert.equal(saved.success, true, saved.error);
  assert.equal(sheets.info.rows[1][10], saved.photoId);
  assert.equal(sheets.info.rows[1][13], saved.audioId);
  assert.equal(gas.deleteHotspot({ ...login(), id: 'one' }).success, true);
  assert.equal(files.get(saved.photoId).trashed, true);
  assert.equal(files.get(saved.audioId).trashed, true);
  assert.equal(photo.trashed, false);
  assert.equal(audio.trashed, false);
  assert.deepEqual(sheets.info.rows[1], spot('two', 'b', 'photo', 'audio'));
  assert.equal(gas.deleteHotspot({ ...login(peer), fileId: 'b', id: 'two' }).success, true);
  assert.equal(photo.trashed, true);
  assert.equal(audio.trashed, true);
});

for (const failure of ['owner', 'owner response', 'info']) {
  test('failed ' + failure + ' write leaves neither spot nor owner nor live uploads', () => {
    const { gas, login, sheets, files } = tour();
    const sheet = failure === 'info' ? sheets.info : sheets.hotspotOwners;
    const append = sheet.appendRow;
    sheet.appendRow = line => {
      if (failure === 'owner response') append(line);
      throw new Error('write failed');
    };
    const result = gas.saveHotspot({ ...login(), photoUpload: {}, audioUpload: {} });
    assert.equal(result.success, false);
    assert.deepEqual(sheets.hotspotOwners.rows, [ownerHeader]);
    assert.equal(sheets.info.rows.length, 1);
    if (failure === 'info') assert.equal(files.size, 2);
    for (const file of files.values()) assert.equal(file.trashed, true);
  });
}

test('lost info response preserves committed attachments and owner on create and update', () => {
  const { gas, login, sheets, files } = tour();
  const info = sheets.info;
  const append = info.appendRow;
  info.appendRow = line => { append(line); throw new Error('response lost'); };
  const data = { ...login(), audioId: '', audioUpload: {}, photoUpload: {} };
  const saved = gas.saveHotspot(data);
  assert.ok(saved.cleanupRequired || saved.partialSuccess);
  const row = info.rows[1];
  assert.deepEqual(sheets.hotspotOwners.rows, [ownerHeader, [row[12], 'author', 'red']]);
  assert.equal(files.get(row[10]).trashed, false);
  assert.equal(files.get(row[13]).trashed, false);
  const range = info.getRange;
  info.getRange = (...args) => {
    const result = range(...args);
    const write = result.setValues;
    result.setValues = values => { write(values); throw new Error('response lost'); };
    return result;
  };
  const changed = gas.updateHotspot(data, row[12]);
  assert.ok(changed.cleanupRequired || changed.partialSuccess);
  assert.equal(files.size, 4);
  assert.equal(files.get(row[10]).trashed, false);
  assert.equal(files.get(row[13]).trashed, false);
  assert.deepEqual([...gas.loadHotspots(data).editableIds], [row[12]]);
});

test('when readback fails the server flags uncertainty and preserves the live files', () => {
  const { gas, login, sheets, files } = tour();
  const append = sheets.info.appendRow;
  sheets.info.appendRow = line => {
    append(line);
    sheets.info.getRange = () => { throw new Error('offline'); };
    throw new Error('response lost');
  };
  const result = gas.saveHotspot({ ...login(), photoUpload: {}, audioUpload: {} });
  assert.equal(result.cleanupRequired, true);
  const row = sheets.info.rows[1];
  assert.deepEqual(sheets.hotspotOwners.rows[1], [row[12], 'author', 'red']);
  assert.equal(files.get(row[10]).trashed, false);
  assert.equal(files.get(row[13]).trashed, false);
});

test('failed owner cleanup is reported and repeatable without loss or expanding access', () => {
  const { gas, login, sheets, parent } = tour({
    info: [spot('one'), spot('keep', 'b')], owners: [['one', 'author', 'red'], ['keep', 'peer', 'red']]
  });
  const owners = sheets.hotspotOwners;
  const original = { ...owners };
  owners.deleteRow = owners.deleteRows = () => { throw new Error('failure'); };
  const result = gas.deleteHotspot({ ...login(), id: 'one' });
  assert.ok(result.partialSuccess && result.success);
  assert.deepEqual(sheets.info.rows.slice(1), [spot('keep', 'b')]);
  assert.deepEqual([...gas.loadHotspots({ ...login(), fileId: 'b' }).editableIds], []);
  Object.assign(owners, original);
  const lock = gas.acquireLock_();
  try {
    gas.pruneHotspotOwners_(parent);
    gas.pruneHotspotOwners_(parent);
  } finally { lock.releaseLock(); }
  assert.deepEqual(owners.rows, [ownerHeader, ['keep', 'peer', 'red']]);
});

test('deleting one spot never rewrites unrelated ambiguous or pending owner entries', () => {
  const unrelated = [['dup', 'peer', 'red'], ['orphan', 'author', 'red']];
  const { gas, login, sheets } = tour({
    info: [spot('one'), spot('dup'), spot('dup', 'b')],
    owners: [['one', 'author', 'red'], ...unrelated]
  });
  assert.equal(gas.deleteHotspot({ ...login(), id: 'one' }).success, true);
  assert.deepEqual(sheets.hotspotOwners.rows, [ownerHeader, ...unrelated]);
});

test('an ambiguous ID cannot regain access when the installer deletes a padded duplicate', () => {
  const { gas, login } = tour({
    info: [spot('one'), spot('one ', 'b')], owners: [['one', 'author', 'red']]
  });
  assert.deepEqual([...gas.loadHotspots(login()).editableIds], []);
  assert.equal(gas.deleteHotspot({ ...login(installer), fileId: 'b', id: 'one ' }).success, true);
  assert.deepEqual([...gas.loadHotspots(login()).editableIds], []);
});

test('a lost delete response still cleans the confirmed orphan without deleting shared media', () => {
  const { gas, login, sheets, file } = tour({
    info: [spot('one', 'a', 'photo', 'audio'), spot('keep', 'b', 'photo')],
    owners: [['one', 'author', 'red'], ['keep', 'peer', 'red']]
  });
  const photo = file('photo');
  const audio = file('audio');
  const remove = sheets.info.deleteRow;
  sheets.info.deleteRow = row => { remove(row); throw new Error('response lost'); };
  assert.equal(gas.deleteHotspot({ ...login(), id: 'one' }).success, true);
  assert.deepEqual(sheets.hotspotOwners.rows, [ownerHeader, ['keep', 'peer', 'red']]);
  assert.equal(photo.trashed, false);
  assert.equal(audio.trashed, true);
});

test('failed deletion leaves info, ownership and live attachments untouched', () => {
  const { gas, login, sheets, file } = tour({
    info: [spot('one', 'a', 'photo', 'audio')], owners: [['one', 'author', 'red']]
  });
  const photo = file('photo');
  const audio = file('audio');
  sheets.info.deleteRow = () => { throw new Error('write failed'); };
  assert.equal(gas.deleteHotspot({ ...login(), id: 'one' }).success, false);
  assert.deepEqual(sheets.info.rows[1], spot('one', 'a', 'photo', 'audio'));
  assert.deepEqual(sheets.hotspotOwners.rows, [ownerHeader, ['one', 'author', 'red']]);
  assert.equal(photo.trashed, false);
  assert.equal(audio.trashed, false);
});

test('image removal invalidates ambiguous ownership before deleting info and prunes afterwards', () => {
  const { gas, login, sheets, file } = tour({
    info: [spot('one', 'a', 'shared', 'audio'), spot('dup'), spot('dup', 'b'), spot('keep', 'b', 'shared')],
    owners: [['one', 'author', 'red'], ['dup', 'author', 'red'], ['keep', 'peer', 'red']]
  });
  const scene = file('a');
  const photo = file('shared');
  const audio = file('audio');
  gas.getEditableSceneContext_ = fileId => ({ fileId, file: scene, parentFolderIds: ['root'] });
  gas.invalidateFolderListCaches_ = () => true;
  const removed = gas.deleteImageFile(login(installer));
  assert.equal(removed.success, true, removed.error);
  assert.equal(removed.deletedHotspots, 2);
  assert.equal(scene.trashed, true);
  assert.equal(photo.trashed, false);
  assert.equal(audio.trashed, true);
  assert.deepEqual(sheets.info.rows.slice(1), [spot('dup', 'b'), spot('keep', 'b', 'shared')]);
  assert.deepEqual(sheets.hotspotOwners.rows, [ownerHeader, ['keep', 'peer', 'red']]);
  assert.deepEqual([...gas.loadHotspots({ ...login(), fileId: 'b' }).editableIds], []);
});

test('bulk imports use server IDs without granting all-scope editors access to unattributed work', () => {
  const { gas, login, sheets, sheet } = tour({ scope: 'all' });
  const external = sheet('external', [[], [1, 'School', '=members!B2', '=groups!B2', '', '', '', '']]);
  gas.getStudentSheetContext_ = () => ({ sheet: external });
  gas.getConfigFromFolder_ = () => ({ images: [{ id: 'a', name: 'School' }] });
  const result = gas.bulkImportStudentSheet(login(installer));
  assert.equal(result.count, 1, result.error);
  assert.equal(external.rows[1][7], '済');
  const row = sheets.info.rows[1];
  assert.equal(row.length, 14);
  assert.ok(row[12]);
  assert.deepEqual(row.slice(2, 4), ["'=members!B2", "'=groups!B2"]);
  assert.deepEqual(sheets.hotspotOwners.rows, [ownerHeader]);
  const data = login(peer);
  assert.deepEqual([...gas.loadHotspots(data).editableIds], []);
  assert.throws(() => gas.updateHotspot(data, row[12]), { message: 'HOTSPOT_UNAVAILABLE' });
  assert.throws(() => gas.deleteHotspot({ ...data, id: row[12] }), { message: 'HOTSPOT_UNAVAILABLE' });
  assert.equal(gas.updateHotspot(login(installer), row[12]).success, true);
});
