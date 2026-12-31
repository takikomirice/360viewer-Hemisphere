const assert = require('node:assert/strict');
const { createHmac, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createSession, createRoster, createClock } = require('./helpers/access-fixtures');

const source = fs.readFileSync(path.join(__dirname, '../src/server/access.js'), 'utf8');
const owner = 'installer@example.test';
const student = 'student@example.test';
const key = 'HEMISPHERE_INSTALLER';

function environment() {
  const clock = createClock();
  const session = createSession(owner);
  const roster = createRoster({
    members: [['m1', student, 'g1', 'group', false], ['m2', 'other@example.test', '', 'self', false]],
    groups: [['g1', 'Group', false]]
  });
  const state = {
    clock, session, roster, scriptId: 'script', id: 'sheet', menu: true, locked: false,
    permissions: [{ type: 'user', role: 'owner', emailAddress: owner }],
    metadata: [], properties: {}, sheets: [], writes: [], opens: [], reads: 0
  };
  const ss = {
    getId: () => state.id,
    getSheetByName: name => state.sheets.includes(name) ? roster.getSheetByName(name) || {} : null,
    getDeveloperMetadata: () => state.metadata.map(([k, v]) => ({ getKey: () => k, getValue: () => v })),
    addDeveloperMetadata(k, v, visibility) {
      assert.equal(visibility, 'DOCUMENT');
      if (state.interrupted) throw new Error('interrupted');
      state.metadata.push([k, v]);
      state.writes.push('sheet');
      return ss;
    }
  };
  state.ss = state.active = ss;
  const properties = {
    getProperty: k => state.properties[k] ?? null,
    getProperties: () => ({ ...state.properties }),
    setProperty(k, v) {
      state.properties[k] = v;
      state.writes.push('script');
      return properties;
    }
  };
  state.gas = vm.createContext({
    Session: session, Date: clock.Date, ScriptApp: { getScriptId: () => state.scriptId },
    PropertiesService: { getScriptProperties: () => properties },
    SpreadsheetApp: {
      getActiveSpreadsheet() {
        if (state.active instanceof Error) throw state.active;
        return state.active;
      },
      openById(id) { state.opens.push(id); return ss; },
      DeveloperMetadataVisibility: { DOCUMENT: 'DOCUMENT' }, flush() {}
    },
    Drive: { Permissions: { list(id, options) {
      assert.equal(id, state.id);
      assert.equal(options.includePermissionsForView, 'published');
      if (state.permissions instanceof Error) throw state.permissions;
      return { permissions: state.permissions, nextPageToken: state.nextPageToken };
    } } },
    Utilities: {
      getUuid: randomUUID,
      computeHmacSha256Signature: (value, secret) => createHmac('sha256', secret).update(value).digest(),
      base64EncodeWebSafe: bytes => bytes.toString('base64url')
    },
    getSpreadsheetMenuContainer_() {
      if (!state.menu || !state.active) throw new Error('menu required');
      return state.active;
    },
    acquireLock_() {
      assert.equal(state.locked, false);
      state.locked = true;
      return { releaseLock() { state.locked = false; } };
    },
    readMemberRoster_(parent) {
      state.reads++;
      assert.equal(parent, ss);
      if (state.rosterError) throw new Error(state.rosterError);
      function objects(name) {
        const [header, ...rows] = parent.getSheetByName(name).getDataRange().getValues();
        return rows.map(row => Object.fromEntries(header.map((k, i) => [k, row[i]])));
      }
      return { members: objects('members'), groups: objects('groups') };
    }
  });
  vm.runInContext(source, state.gas);
  return state;
}

function initialized() {
  const state = environment();
  state.gas.bindInstaller_();
  state.sheets.push('members', 'groups');
  state.gas.activateInstaller_('new');
  state.writes.length = state.reads = 0;
  return state;
}

function denied(state, code) {
  const actor = state.gas.resolveActor_({ role: 'owner', email: owner, __editToken: 'fake' });
  assert.equal(actor.role, 'viewer');
  assert.equal(actor.code, code);
  assert.equal(actor.memberId, undefined);
  assert.deepEqual(state.writes, []);
  assert.deepEqual(state.roster.writes, []);
  return actor;
}

test('email normalization accepts a single address and rejects invalid cells and non-strings', () => {
  const { gas } = environment();
  assert.equal(gas.normalizeMemberEmail_(' Student+1@School.Example.Test '), 'student+1@school.example.test');
  assert.equal(gas.normalizeMemberEmail_(" O'Neil+1@Example.Test "), "o'neil+1@example.test");
  assert.equal(gas.normalizeMemberEmail_(" Trail'@Example.Test "), "trail'@example.test");
  for (const value of [null, {}, [owner], '', 'x@', '@x.test', 'a@b@c.test', 'a b@c.test',
    "'name@example.test", "a@o'neil.test", "=o'neil@example.test", 'trail.@example.test',
    'a..b@c.test', 'x@.test', '=x@c.test', '+x@c.test', '-x@c.test', 'a@b.test,c@d.test']) {
    assert.equal(gas.normalizeMemberEmail_(value), '');
  }
});

test('first visit never installs, menu binding persists on both sides but grants no access', () => {
  const state = environment();
  denied(state, 'IDENTITY_UNAVAILABLE');
  state.session.activeEmail = owner.toUpperCase();
  state.gas.bindInstaller_();
  assert.equal(state.locked, false);
  assert.equal(state.metadata.length, 1);
  const binding = JSON.parse(state.properties[key]);
  assert.equal(binding.mode, 'migrating');
  for (const record of [binding, JSON.parse(state.metadata[0][1])]) {
    assert.equal(record.owner, owner);
    assert.equal(record.spreadsheetId, state.id);
    assert.equal(record.scriptId, state.scriptId);
  }
  state.writes.length = 0;
  assert.throws(() => state.gas.bindInstaller_());
  assert.equal(state.locked, false);
  denied(state, 'EDIT_FORBIDDEN');
  assert.equal(state.reads, 0);
});

test('binding requires the private parent menu, visitor, executor and sole live owner', () => {
  for (const change of [
    s => { s.menu = false; }, s => { s.active = null; }, s => { s.scriptId = ''; },
    s => { s.id = ''; }, s => { s.session.activeEmail = ''; }, s => { s.session.effectiveEmail = ''; },
    s => { s.session.activeEmail = s.session.effectiveEmail = student; },
    s => { s.session.effectiveEmail = student; }, s => { s.permissions = []; },
    s => { s.permissions[0].emailAddress = ''; }, s => { s.permissions[0].deleted = true; },
    s => { s.permissions[0].role = 'writer'; }, s => { s.nextPageToken = 'more'; },
    s => { s.permissions = new Error('unavailable'); },
    s => { s.gas.Utilities.getUuid = () => ''; },
    ...['domain', 'group', 'user', 'anyone'].map(type => s => s.permissions.push({ type, role: 'reader' }))
  ]) {
    const state = environment();
    change(state);
    assert.throws(() => state.gas.bindInstaller_(), /IDENTITY_UNAVAILABLE|OWNER_ONLY/, String(change));
    assert.equal(state.locked, false);
    assert.deepEqual(state.writes, []);
  }
});

test('new setup rejects existing tours and member sheets without changing either store', () => {
  for (const name of ['config', 'info', 'scenes', 'members', 'groups', 'hotspotOwners', 'EDIT_KEY', 'STUDENT_SHEET_ID']) {
    const state = environment();
    if (name.includes('_')) state.properties[name] = 'old';
    else state.sheets.push(name);
    assert.throws(() => state.gas.bindInstaller_(), /MIGRATION_REQUIRED|IDENTITY_UNAVAILABLE/);
    assert.deepEqual(state.writes, []);
  }
});

test('migration can inspect and resume only the original installation path under the same owner', () => {
  const state = environment();
  const { gas } = state;
  state.sheets.push('config');
  assert.equal(gas.inspectInstaller_().source, 'legacy');
  assert.deepEqual(state.writes, []);
  gas.prepareInstaller_('legacy');
  state.sheets.push('members', 'groups');
  state.writes.length = 0;
  assert.deepEqual({ ...gas.inspectInstaller_() }, { ss: state.ss, source: 'legacy', mode: 'migrating' });
  assert.equal(gas.prepareInstaller_('legacy'), state.ss);
  assert.throws(() => gas.activateInstaller_('new'));
  state.rosterError = 'ROSTER_CHANGED';
  assert.throws(() => gas.activateInstaller_('legacy'));
  state.rosterError = false;
  state.permissions.push({ type: 'anyone', role: 'reader' });
  assert.throws(() => gas.activateInstaller_('legacy'));
  state.permissions.pop();
  state.session.activeEmail = state.session.effectiveEmail = student;
  assert.throws(() => gas.prepareInstaller_('legacy'));
  assert.throws(() => gas.activateInstaller_('legacy'));
  assert.deepEqual(state.writes, []);
  state.session.activeEmail = state.session.effectiveEmail = owner;
  gas.activateInstaller_('legacy');
  assert.equal(gas.resolveActor_().role, 'owner');
  state.writes.length = 0;
  assert.throws(() => gas.prepareInstaller_('legacy'));
  assert.throws(() => gas.bindInstaller_());
  assert.deepEqual(state.writes, []);
});

test('interrupted first write cannot activate, the original installer can resume preparation', () => {
  const state = environment();
  state.interrupted = true;
  assert.throws(() => state.gas.bindInstaller_(), /interrupted/);
  assert.equal(state.locked, false);
  state.interrupted = false;
  state.writes.length = 0;
  assert.throws(() => state.gas.activateInstaller_('new'));
  denied(state, 'IDENTITY_UNAVAILABLE');
  state.gas.prepareInstaller_('new');
  assert.equal(state.metadata.length, 1);
  assert.equal(state.gas.inspectInstaller_().mode, 'migrating');
});

test('web reader uses the bound sheet without identity, permissions or roster calls', () => {
  const state = initialized();
  state.menu = false;
  state.active = null;
  state.permissions = new Error('must not check sharing');
  state.session.getActiveUser = state.session.getEffectiveUser = () => { throw new Error('must not identify'); };
  assert.equal(state.gas.getTourSpreadsheet_(), state.ss);
  assert.deepEqual(state.opens, ['sheet']);
  assert.equal(state.reads, 0);
  assert.deepEqual(state.writes, []);
});

for (const method of ['openById', 'getId', 'getDeveloperMetadata', 'getKey', 'getValue', 'getProperty']) {
  test('one failed ' + method + ' after authorization stops the current parent lookup', () => {
    const state = initialized();
    const { gas, ss } = state;
    state.active = null;
    state.menu = false;
    state.session.activeEmail = student;
    const draft = { __actor: gas.getEditAccess_().actorKey };
    assert.equal(gas.requireAction_('saveHotspot', draft).role, 'editor');

    const metadata = ss.getDeveloperMetadata();
    ss.getDeveloperMetadata = () => metadata;
    const service = [gas.SpreadsheetApp, ss, metadata[0], gas.PropertiesService.getScriptProperties()]
      .find(item => typeof item[method] === 'function');
    const read = service[method];
    service[method] = () => {
      service[method] = read;
      throw new Error('temporary service outage');
    };
    const message = method === 'getProperty' ? 'IDENTITY_UNAVAILABLE' : 'ACCESS_CHECK_FAILED';
    assert.throws(() => gas.getAppSpreadsheet_(), { message });
    assert.equal(gas.getAppSpreadsheet_(), ss);
    assert.deepEqual(state.writes, []);
    assert.deepEqual(state.roster.writes, []);
  });
}

test('web context without an active-container API checks script and parent before reading a roster', () => {
  const state = initialized();
  state.active = new Error('not available');
  state.menu = false;
  state.session.activeEmail = student;
  assert.equal(state.gas.resolveActor_().role, 'editor');
  state.scriptId = 'copy';
  denied(state, 'IDENTITY_UNAVAILABLE');
  assert.deepEqual(state.opens, ['sheet']);
  assert.equal(state.reads, 1);
});

test('missing owner even in two matching records cannot be replaced by the visitor', () => {
  const state = initialized();
  const unowned = raw => JSON.stringify({ ...JSON.parse(raw), owner: '' });
  state.metadata[0][1] = unowned(state.metadata[0][1]);
  state.properties[key] = unowned(state.properties[key]);
  assert.throws(() => state.gas.prepareInstaller_('new'), /IDENTITY_UNAVAILABLE/);
  denied(state, 'IDENTITY_UNAVAILABLE');
});

test('an invalid script binding or executor stops before any parent lookup or account comparison', () => {
  for (const change of [
    s => { s.session.effectiveEmail = student; },
    s => { s.scriptId = 'copy'; },
    s => { s.properties[key] = '{'; },
    s => { s.properties[key] = JSON.stringify({ ...JSON.parse(s.properties[key]), spreadsheetId: ' ' }); }
  ]) {
    const state = initialized();
    const draft = { __actor: state.gas.getEditAccess_().actorKey };
    state.active = null;
    state.session.activeEmail = student;
    change(state);
    assert.throws(() => state.gas.requireAction_('saveHotspot', draft), { message: 'IDENTITY_UNAVAILABLE' });
    assert.deepEqual(state.opens, []);
    assert.equal(state.reads, 1);
  }
});

test('sheet access exceptions preserve only the same owner draft, inconsistent records never do', () => {
  const fail = () => { throw new Error('private service details'); };
  for (const change of [
    s => { s.ss.getId = fail; },
    s => { s.ss.getDeveloperMetadata = () => [{ getKey: fail, getValue: fail }]; },
    s => { s.ss.getDeveloperMetadata = () => [{ getKey: () => key, getValue: fail }]; }
  ]) {
    const state = initialized();
    const draft = { __actor: state.gas.getEditAccess_().actorKey };
    const check = () => state.gas.requireAction_('updateHotspot', draft);
    state.metadata[0][1] = '{}';
    assert.throws(check, { message: 'IDENTITY_UNAVAILABLE' });
    change(state);
    assert.throws(check, { message: 'ACCESS_CHECK_FAILED' });
    assert.deepEqual({ ...state.gas.getEditAccess_() }, { canEdit: false, canManage: false, actorKey: '' });
    state.session.activeEmail = student;
    assert.throws(check, { message: 'ACCOUNT_CHANGED' });
    assert.equal(state.reads, 1);
    assert.deepEqual(state.writes, []);
    assert.deepEqual(state.roster.writes, []);
  }
});

test('another script, sheet, missing or conflicting records and copies cannot read, edit or re-bind', () => {
  for (const change of [
    s => { s.scriptId = 'other'; }, s => { s.id = 'other'; },
    s => { s.active = null; s.id = 'other'; },
    s => { s.ss.getDeveloperMetadata = () => [null]; },
    s => { s.ss.getDeveloperMetadata = () => [{ getKey: () => key }]; },
    s => { s.metadata.length = 0; }, s => { s.metadata.push(s.metadata[0]); },
    s => { s.metadata[0][1] = '{}'; }, s => { s.properties[key] = ''; },
    s => { s.properties[key] = 'bad'; }, s => { delete s.properties[key]; },
    s => { delete s.properties[key]; s.id = 'copy'; s.scriptId = 'copy'; s.sheets.push('config'); },
    s => { s.metadata.length = 0; delete s.properties[key]; s.sheets.push('config'); }
  ]) {
    const state = initialized();
    change(state);
    assert.throws(() => state.gas.getTourSpreadsheet_(), { message: 'IDENTITY_UNAVAILABLE' }, String(change));
    assert.throws(() => state.gas.bindInstaller_());
    assert.throws(() => state.gas.prepareInstaller_('legacy'));
    denied(state, 'IDENTITY_UNAVAILABLE');
    assert.equal(state.reads, 0);
    if (state.scriptId !== 'script' || state.active) assert.deepEqual(state.opens, []);
  }
});

test('visitor, never executor or payload, selects the latest role and stable opaque account marker', () => {
  const state = initialized();
  state.active = null;
  state.menu = false;
  const admin = state.gas.resolveActor_();
  assert.equal(admin.role, 'owner');
  assert.equal(admin.memberId, 'owner');
  state.session.activeEmail = student.toUpperCase();
  const editor = state.gas.resolveActor_({ email: owner, role: 'owner', __actor: admin.actorKey });
  assert.deepEqual({ ...editor }, {
    role: 'editor', memberId: 'm1', groupId: 'g1', scope: 'group', actorKey: editor.actorKey
  });
  assert.ok(admin.actorKey && editor.actorKey);
  assert.notEqual(editor.actorKey, admin.actorKey);
  assert.doesNotMatch(JSON.stringify([editor, admin]), /@example\.test/);
  state.clock.advance(31 * 86400000);
  assert.equal(state.gas.resolveActor_().actorKey, editor.actorKey);
  state.session.activeEmail = 'other@example.test';
  assert.notEqual(state.gas.resolveActor_().actorKey, editor.actorKey);
  state.session.activeEmail = 'unknown@example.test';
  const unregistered = denied(state, 'EDIT_FORBIDDEN');
  assert.ok(unregistered.actorKey);
  assert.notEqual(unregistered.actorKey, editor.actorKey);
  assert.equal(state.reads, 5);
});

test('unavailable visitor or a changed deployment, owner or sharing never reaches the roster', () => {
  for (const change of [
    s => { s.session.activeEmail = ''; }, s => { s.session.effectiveEmail = ''; },
    s => { s.session.getActiveUser = () => { throw new Error('identity failed'); }; },
    s => { s.session.effectiveEmail = student; }, s => { s.permissions = []; },
    s => { s.session.activeEmail = s.session.effectiveEmail = s.permissions[0].emailAddress = student; },
    s => { s.permissions.push({ type: 'group', role: 'writer' }); }
  ]) {
    const state = initialized();
    change(state);
    denied(state, 'IDENTITY_UNAVAILABLE');
    assert.equal(state.reads, 0);
  }
});

test('a temporary check failure preserves only the authenticated account comparison, never edit access', () => {
  const state = initialized();
  const { gas, session } = state;
  const draft = { __actor: gas.getEditAccess_().actorKey };
  const permissions = state.permissions;
  state.permissions = new Error('private Drive details');
  assert.deepEqual({ ...gas.getEditAccess_() }, { canEdit: false, canManage: false, actorKey: '' });
  assert.equal(denied(state, 'ACCESS_CHECK_FAILED').actorKey, draft.__actor);
  const check = () => gas.requireAction_('saveHotspot', draft);
  assert.throws(check, { message: 'ACCESS_CHECK_FAILED' });
  assert.throws(() => gas.rethrowAccessError_(new Error('ACCESS_CHECK_FAILED')), { message: 'ACCESS_CHECK_FAILED' });
  session.activeEmail = student;
  assert.throws(check, { message: 'ACCOUNT_CHANGED' });
  session.effectiveEmail = student;
  assert.throws(check, { message: 'IDENTITY_UNAVAILABLE' });
  session.activeEmail = session.effectiveEmail = owner;
  state.permissions = [...permissions, { type: 'anyone', role: 'reader' }];
  assert.throws(check, { message: 'IDENTITY_UNAVAILABLE' });
  state.permissions = permissions;
  assert.equal(check().role, 'owner');
  assert.equal(state.reads, 2);
  assert.deepEqual(state.writes, []);
  assert.deepEqual(state.roster.writes, []);
});

test('only an explicit temporary roster error allows a same-account draft to survive', () => {
  const state = initialized();
  const { gas, session } = state;
  session.activeEmail = student;
  const draft = { __actor: gas.getEditAccess_().actorKey };
  const check = () => gas.requireAction_('updateHotspot', draft);
  state.rosterError = 'ACCESS_CHECK_FAILED';
  assert.throws(check, { message: 'ACCESS_CHECK_FAILED' });
  assert.deepEqual({ ...gas.getEditAccess_() }, { canEdit: false, canManage: false, actorKey: '' });
  session.activeEmail = owner;
  assert.throws(check, { message: 'ACCOUNT_CHANGED' });
  session.activeEmail = student;
  state.rosterError = 'ROSTER_CHANGED';
  assert.throws(check, { message: 'IDENTITY_UNAVAILABLE' });
  assert.deepEqual(state.writes, []);
  assert.deepEqual(state.roster.writes, []);
});

test('roster errors deny even the installer, duplicate matches and reserved IDs cannot promote a student', () => {
  const state = initialized();
  state.rosterError = 'private roster failure';
  denied(state, 'IDENTITY_UNAVAILABLE');
  state.session.activeEmail = student;
  denied(state, 'IDENTITY_UNAVAILABLE');
  state.rosterError = false;
  const members = state.roster.getSheetByName('members');
  members.getRange(2, 1).setValue('owner');
  state.roster.writes.length = 0;
  denied(state, 'IDENTITY_UNAVAILABLE');
  members.getRange(2, 1).setValue('m1');
  members.appendRow(['m3', student.toUpperCase(), '', 'self', false]);
  state.roster.writes.length = 0;
  denied(state, 'IDENTITY_UNAVAILABLE');
});

test('member and group suspension and scope changes are read from the live roster every time', () => {
  const state = initialized();
  state.session.activeEmail = student;
  const marker = state.gas.resolveActor_().actorKey;
  const group = state.roster.getSheetByName('groups').getRange(2, 3);
  const member = state.roster.getSheetByName('members').getRange(2, 5);
  group.setValue(true);
  state.roster.writes.length = 0;
  assert.equal(denied(state, 'EDIT_FORBIDDEN').actorKey, marker);
  member.setValue(true);
  group.setValue(false);
  state.roster.writes.length = 0;
  denied(state, 'EDIT_FORBIDDEN');
  member.setValue(false);
  state.roster.getSheetByName('members').getRange(2, 4).setValue('all');
  const resumed = state.gas.resolveActor_();
  assert.equal(resumed.scope, 'all');
  assert.equal(resumed.actorKey, marker);
});
