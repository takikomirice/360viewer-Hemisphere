const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createRoster, createSession } = require('./helpers/access-fixtures');

const source = fs.readFileSync(path.join(__dirname, '../src/server/members.js'), 'utf8');
const owner = 'installer@example.test';
const request = { __actor: 'owner-tab' };
const member = ['m1', 'first@example.test', 'g1', 'group', false];
const group = ['g1', '1班', false];
const seed = { members: [member], groups: [group] };

function fixture(data = seed) {
  const ss = createRoster(data);
  ss.getId = () => 'parent';
  const session = createSession(owner);
  const events = [];
  const state = { locked: false, file: { ownedByMe: true, shared: false } };
  for (const name of ['members', 'groups']) {
    const sheet = ss.getSheetByName(name);
    const getDataRange = sheet.getDataRange;
    sheet.getDataRange = () => {
      if (state.failFlush) events.push(['read', state.locked, name]);
      return {
        ...getDataRange(),
        getFormulas: () => state.formulaSheet === name ? [['=TRUE()']] : []
      };
    };
    const getRange = sheet.getRange;
    sheet.getRange = (...args) => {
      const range = getRange(...args);
      range.setNumberFormat = () => range;
      return range;
    };
  }
  const gas = vm.createContext({
    Session: session,
    Drive: { Files: { get(id) {
      assert.equal(id, 'parent');
      return state.file;
    } } },
    Utilities: {
      getUuid: randomUUID,
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (algorithm, value, encoding) => createHash(algorithm).update(value, encoding).digest(),
      base64EncodeWebSafe: bytes => bytes.toString('base64url')
    },
    SpreadsheetApp: { flush() {
      events.push(['flush', state.locked, ss.writes.length]);
      if (state.failFlush) throw new Error('sheet failure containing sensitive data');
    } },
    getTourSpreadsheet_: () => ss,
    normalizeMemberEmail_(value) {
      const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
    },
    requireAction_(action, payload) {
      assert.equal(action, 'members.manage');
      if (session.activeEmail !== owner) throw new Error('OWNER_ONLY');
      if (payload.__actor !== request.__actor) throw new Error('ACCOUNT_CHANGED');
      events.push(['auth', state.locked]);
      return { role: 'owner', memberId: 'owner', groupId: '', scope: 'all' };
    },
    acquireLock_() {
      assert.equal(state.locked, false);
      state.locked = true;
      state.onLock?.();
      return { releaseLock() {
        events.push(['release', ss.writes.length]);
        state.locked = false;
      } };
    }
  });
  vm.runInContext(source, gas, { filename: 'members.js' });
  return { gas, ss, session, state, events };
}

test('reads typed rows with stable IDs and never initializes sheets while listing', () => {
  const { gas, ss } = fixture();
  const expected = {
    members: [{ memberId: 'm1', email: 'first@example.test', groupId: 'g1', scope: 'group', disabled: false }],
    groups: [{ groupId: 'g1', name: '1班', disabled: false }]
  };
  assert.deepEqual(structuredClone(gas.readMemberRoster_(ss)), expected);
  const { revision, ...roster } = gas.listMembers(request);
  assert.ok(revision);
  assert.deepEqual(structuredClone(roster), expected);
  assert.deepEqual(ss.writes, []);
});

test('rejects duplicate, malformed, reserved, orphaned and formula-driven roster rows', () => {
  for (const row of [
    ['owner', 'second@example.test', '', 'self', false],
    ['m1', 'second@example.test', '', 'self', false],
    ['m2', 'FIRST@example.test', '', 'self', true],
    ['m2', 'broken', '', 'all', false],
    ['m2', 'second@example.test', 'missing', 'group', false],
    ['m2', 'second@example.test', '', 'owner', false],
    ['m2', 'second@example.test', '', 'self', 'FALSE'],
    ['m2', 'second@example.test', '', 'self'],
    []
  ]) {
    const { gas, ss } = fixture({ ...seed, members: [member, row] });
    assert.throws(() => gas.readMemberRoster_(ss), { message: 'ROSTER_CHANGED' });
    assert.deepEqual(ss.writes, []);
  }
  for (const row of [['g1', '重複', true], ['', '空', false], ['g2', '', false], ['g2', '2班', 0]]) {
    const { gas, ss } = fixture({ ...seed, groups: [group, row] });
    assert.throws(() => gas.readMemberRoster_(ss), { message: 'ROSTER_CHANGED' });
    assert.deepEqual(ss.writes, []);
  }
  for (const name of ['members', 'groups']) {
    const { gas, ss, state } = fixture();
    state.formulaSheet = name;
    assert.throws(() => gas.listMembers(request), { message: 'ROSTER_CHANGED' });
    assert.deepEqual(ss.writes, []);
  }
});

test('missing sheets, wrong headers and failed reads refuse access without touching either sheet', () => {
  for (const name of ['members', 'groups']) {
    for (const fault of ['missing', 'header', 'read']) {
      const { gas, ss } = fixture();
      const sheet = ss.getSheetByName(name);
      if (fault === 'missing') {
        const get = ss.getSheetByName;
        ss.getSheetByName = key => key === name ? null : get(key);
      } else if (fault === 'header') {
        sheet.getRange(1, 1).setValue('wrong');
        ss.writes.length = 0;
      } else {
        sheet.getDataRange = () => { throw new Error('internal error with private data'); };
      }
      assert.throws(() => gas.listMembers(request), { message: fault === 'read' ? 'ACCESS_CHECK_FAILED' : 'ROSTER_CHANGED' });
      assert.deepEqual(ss.writes, []);
    }
  }
});

test('setup requires a private, owned parent before creating headers and preserves existing data', () => {
  const { gas, state, ss } = fixture({});
  const sheets = new Map();
  const parent = {
    getId: ss.getId,
    getSheetByName: name => sheets.get(name),
    insertSheet(name) {
      const sheet = ss.getSheetByName(name);
      // createRoster starts populated with headers, insertSheet starts blank.
      const getLastRow = sheet.getLastRow;
      sheet.getRange(1, 1).setValue('');
      ss.writes.pop();
      sheet.getLastRow = () => sheet.getRange(1, 1).getValue() === '' ? 0 : getLastRow();
      sheets.set(name, sheet);
      return sheet;
    }
  };
  for (const file of [{ ownedByMe: true, shared: true }, { shared: false }, {}]) {
    state.file = file;
    assert.throws(() => gas.createMemberRoster_(parent));
    assert.equal(sheets.size, 0);
    assert.deepEqual(ss.writes, []);
  }
  state.file = { ownedByMe: true, shared: false };
  gas.createMemberRoster_(parent);
  assert.equal(sheets.size, 2);
  assert.deepEqual(ss.writes.map(w => w.values[0]).sort(), [
    ['groupId', 'name', 'disabled'], ['memberId', 'email', 'groupId', 'scope', 'disabled']
  ]);
  sheets.get('groups').appendRow(group);
  sheets.get('members').appendRow(member);
  ss.writes.length = 0;
  gas.createMemberRoster_(parent);
  assert.equal(gas.readMemberRoster_(parent).members[0].memberId, 'm1');
  assert.deepEqual(ss.writes, []);
});

test('setup never silently replaces a missing half of a populated roster', () => {
  for (const missing of ['members', 'groups']) {
    const { gas, ss } = fixture();
    const get = ss.getSheetByName;
    ss.getSheetByName = key => key === missing ? null : get(key);
    ss.insertSheet = name => {
      ss.writes.push({ sheet: name });
      return get(name);
    };
    assert.throws(() => gas.createMemberRoster_(ss), { message: 'ROSTER_CHANGED' });
    assert.deepEqual(ss.writes, []);
  }
});

test('no management endpoint accepts a forged owner, a switched account or an editor', () => {
  for (const api of ['listMembers', 'previewMemberImport', 'commitMemberImport', 'updateMember', 'updateGroup']) {
    const { gas, ss, session, events } = fixture();
    for (const active of ['', 'first@example.test', owner]) {
      session.activeEmail = active;
      assert.throws(() => gas[api]({ __actor: 'wrong', role: 'owner', email: owner, memberId: 'owner' }),
        { message: active === owner ? 'ACCOUNT_CHANGED' : 'OWNER_ONLY' });
    }
    assert.deepEqual(ss.writes, []);
    assert.deepEqual(events, []);
  }
});

test('a group restart keeps individual stops, and restarting an individual leaves their group stopped', () => {
  const { gas, ss } = fixture();
  let roster = gas.listMembers(request);
  function stopMember(disabled) {
    roster = gas.updateMember({ ...request, revision: roster.revision, memberId: 'm1', disabled });
  }
  function stopGroup(disabled) {
    roster = gas.updateGroup({ ...request, revision: roster.revision, groupId: 'g1', disabled });
  }
  stopMember(true);
  stopGroup(true);
  stopGroup(false);
  assert.equal(roster.members[0].disabled, true);
  assert.equal(roster.groups[0].disabled, false);
  stopGroup(true);
  stopMember(false);
  assert.equal(roster.groups[0].disabled, true);
  assert.equal(roster.members[0].disabled, false);
  assert.deepEqual(ss.writes.map(w => w.sheet), ['members', 'groups', 'groups', 'groups', 'members']);
  assert.deepEqual(ss.getSheetByName('members').getDataRange().getValues()[1], member);
  assert.deepEqual(ss.getSheetByName('groups').getDataRange().getValues()[1], ['g1', '1班', true]);
});

test('creation, rename, transfer, removal from group and scope changes use stable IDs and preserve stops', () => {
  const { gas, ss } = fixture({ ...seed, members: [['m1', member[1], 'g1', 'self', true]] });
  const initial = gas.listMembers(request);
  const created = gas.updateGroup({ ...request, revision: initial.revision, name: '1班' });
  const groupId = created.groups[1].groupId;
  assert.ok(groupId && groupId !== 'g1');
  const renamed = gas.updateGroup({ ...request, revision: created.revision, groupId, name: '2班' });
  assert.deepEqual(ss.getSheetByName('groups').getDataRange().getValues().slice(1),
    [group, [groupId, '2班', false]]);
  const moved = gas.updateMember({ ...request, revision: renamed.revision, memberId: 'm1', groupId, scope: 'all' });
  assert.deepEqual(ss.getSheetByName('members').getDataRange().getValues()[1],
    ['m1', member[1], groupId, 'all', true]);
  gas.updateMember({ ...request, revision: moved.revision, memberId: 'm1', groupId: '', scope: 'self' });
  assert.deepEqual(ss.getSheetByName('members').getDataRange().getValues()[1],
    ['m1', member[1], '', 'self', true]);
});

test('changing access or a group name cannot suspend or resume anyone in the same request', () => {
  for (const disabled of [true, false]) {
    const { gas, ss } = fixture({
      members: [['m1', member[1], 'g1', 'self', !disabled]],
      groups: [['g1', '1班', !disabled]]
    });
    const { revision } = gas.listMembers(request);
    const stop = { ...request, revision, disabled };
    for (const change of [{ groupId: '' }, { scope: 'all' }]) {
      assert.throws(() => gas.updateMember({ ...stop, memberId: 'm1', ...change }), { message: 'ROSTER_CHANGED' });
    }
    assert.throws(() => gas.updateGroup({ ...stop, groupId: 'g1', name: '2班' }), { message: 'ROSTER_CHANGED' });
    assert.deepEqual(ss.writes, []);
  }
});

test('invalid updates cannot change roles, addresses, unknown targets, flags, names or scopes', () => {
  const { gas, ss, state } = fixture();
  const { revision } = gas.listMembers(request);
  for (const change of [
    { memberId: 'owner' }, { memberId: 'missing' }, { groupId: 'missing' }, { scope: 'owner' },
    { role: 'owner' }, { email: owner }, { disabled: 1 }, { groupId: null }, { scope: ['all'] }
  ]) {
    assert.throws(() => gas.updateMember({ ...request, revision, memberId: 'm1', ...change }),
      { message: 'ROSTER_CHANGED' });
  }
  for (const change of [
    { groupId: 'missing', disabled: true }, { groupId: 'g1', disabled: 'false' },
    { name: '' }, { name: 1 }, { name: '=1+1' }, { name: '\t+1' }, { name: 'A'.repeat(101) }
  ]) {
    assert.throws(() => gas.updateGroup({ ...request, revision, ...change }), { message: 'ROSTER_CHANGED' });
  }
  assert.deepEqual(ss.writes, []);
  assert.equal(state.locked, false);
});

test('a stale tab cannot undo a stop or overwrite a group change made while waiting for the lock', () => {
  for (const action of ['updateMember', 'updateGroup']) {
    const { gas, ss, state } = fixture();
    const { revision } = gas.listMembers(request);
    const change = action === 'updateMember' ? { memberId: 'm1' } : { groupId: 'g1' };
    assert.throws(() => gas[action]({ ...request, ...change, disabled: false }), { message: 'ROSTER_CHANGED' });
    state.onLock = () => {
      const [name, column] = action === 'updateMember' ? ['members', 5] : ['groups', 3];
      ss.getSheetByName(name).getRange(2, column).setValue(true);
      ss.writes.length = 0;
    };
    assert.throws(() => gas[action]({ ...request, revision, ...change, disabled: false }), { message: 'ROSTER_CHANGED' });
    assert.deepEqual(ss.writes, []);
    assert.equal(state.locked, false);
  }
});

test('authorization is checked again after locking, and flush precedes unlock', () => {
  const { gas, ss, events, state, session } = fixture();
  const { revision } = gas.listMembers(request);
  const payload = { ...request, revision, memberId: 'm1', disabled: true };
  state.onLock = () => { session.activeEmail = member[1]; };
  assert.throws(() => gas.updateMember(payload), { message: 'OWNER_ONLY' });
  assert.equal(state.locked, false);
  assert.deepEqual(ss.writes, []);
  state.onLock = null;
  session.activeEmail = owner;
  events.length = 0;
  gas.updateMember(payload);
  assert.deepEqual(events, [['auth', false], ['auth', true], ['flush', true, 1], ['release', 1]]);
});

const pasted = {
  ...request, emails: [' NEW@example.test ', 'FIRST@example.test', 'new@example.test',
    '=bad@example.test', 'invalid', 'INSTALLER@example.test', 'next@example.test'],
  groupId: 'g1', scope: 'group'
};

test('pasted emails separate new, existing, duplicate and invalid rows, and cannot register the installer', () => {
  const existing = ['m1', member[1], '', 'all', true];
  const { gas, ss, events } = fixture({ ...seed, members: [existing] });
  const { confirmation, ...preview } = gas.previewMemberImport(pasted);
  assert.ok(confirmation);
  assert.deepEqual(structuredClone(preview), {
    newEmails: ['new@example.test', 'next@example.test'],
    existingEmails: [member[1], owner], duplicates: ['new@example.test'],
    invalid: ['=bad@example.test', 'invalid'], groupId: 'g1', scope: 'group'
  });
  assert.deepEqual(ss.writes, []);
  events.length = 0;
  const result = gas.commitMemberImport({ ...pasted, confirmation });
  assert.equal(result.added, 2);
  assert.equal(result.members.length, 3);
  assert.equal(new Set(result.members.map(m => m.memberId)).size, 3);
  assert.equal(ss.writes.length, 1);
  assert.equal(ss.writes[0].row, 3);
  assert.deepEqual(ss.writes[0].values.map(row => row.slice(1)), [
    ['new@example.test', 'g1', 'group', false],
    ['next@example.test', 'g1', 'group', false]
  ]);
  assert.deepEqual(ss.getSheetByName('members').getDataRange().getValues()[1], existing);
  assert.deepEqual(events, [['auth', false], ['auth', true], ['flush', true, 1], ['release', 1]]);
  const again = gas.previewMemberImport(pasted);
  assert.equal(again.newEmails.length, 0);
  assert.equal(gas.commitMemberImport({ ...pasted, confirmation: again.confirmation }).added, 0);
  assert.equal(ss.writes.length, 1);
});

test('commit rejects missing or changed confirmation, addresses, group, scope and duplicate submission', () => {
  const { gas, ss, state } = fixture();
  const { confirmation } = gas.previewMemberImport(pasted);
  for (const change of [
    { confirmation: undefined }, { confirmation: 'forged' }, { groupId: '' }, { scope: 'all' },
    { emails: ['new@example.test', 'other@example.test'] }
  ]) {
    assert.throws(() => gas.commitMemberImport({ ...pasted, confirmation, ...change }),
      { message: 'ROSTER_CHANGED' });
  }
  assert.deepEqual(ss.writes, []);
  assert.equal(state.locked, false);
  gas.commitMemberImport({ ...pasted, confirmation });
  assert.throws(() => gas.commitMemberImport({ ...pasted, confirmation }), { message: 'ROSTER_CHANGED' });
  assert.equal(ss.writes.length, 1);
});

test('commit rechecks membership and destination status after locking before any write', () => {
  for (const action of ['member', 'group']) {
    const { gas, ss, state } = fixture();
    const { confirmation } = gas.previewMemberImport(pasted);
    state.onLock = () => {
      if (action === 'member') ss.getSheetByName('members').appendRow(['m2', 'new@example.test', '', 'self', true]);
      else ss.getSheetByName('groups').getRange(2, 3).setValue(true);
      ss.writes.length = 0;
    };
    assert.throws(() => gas.commitMemberImport({ ...pasted, confirmation }), { message: 'ROSTER_CHANGED' });
    assert.deepEqual(ss.writes, []);
    assert.equal(state.locked, false);
  }
});

test('bad input never falls back to a different import path, and default scope is self', () => {
  const { gas, ss } = fixture();
  for (const change of [
    { groupId: 'missing' }, { scope: 'owner' }, { role: 'owner' }, { emails: 'one@example.test' },
    { emails: [123] }, { students: [] }, { courseId: 'c1' }, { emails: undefined }
  ]) {
    assert.throws(() => gas.previewMemberImport({ ...pasted, ...change }), { message: 'ROSTER_CHANGED' });
  }
  const input = { ...request, emails: ['self@example.test', 'a'.repeat(255) + '@example.test'] };
  const preview = gas.previewMemberImport(input);
  assert.deepEqual([...preview.invalid], [input.emails[1]]);
  assert.deepEqual(ss.writes, []);
  gas.commitMemberImport({ ...input, confirmation: preview.confirmation });
  assert.deepEqual(ss.writes[0].values[0].slice(1), ['self@example.test', '', 'self', false]);
});

test('failure to obtain the installer address when confirming does not disclose details or write', () => {
  const { gas, session, ss, state } = fixture();
  const { confirmation } = gas.previewMemberImport(pasted);
  session.getActiveUser = () => { throw new Error('data private to installer'); };
  assert.throws(() => gas.commitMemberImport({ ...pasted, confirmation }), { message: 'IDENTITY_UNAVAILABLE' });
  assert.equal(state.locked, false);
  assert.deepEqual(ss.writes, []);
});

const classroom = {
  ...request, courseId: 'c1', groupId: 'g1', scope: 'all',
  students: [
    { id: 's1', email: 'First@example.test' }, { id: 's2', email: 'New@example.test' },
    { id: 's3', email: 'NEW@example.test' }, { id: 's4', email: 'invalid' }
  ]
};

function classroomFixture() {
  const f = fixture({ ...seed, members: [['m1', member[1], '', 'self', true]] });
  f.gas.verifiedClassroomEmails_ = payload => {
    f.events.push(['verify', f.state.locked, payload.courseId, payload.students.map(s => s.id)]);
    if (f.state.classroomError) throw new Error(f.state.classroomError);
    return payload.students.map(s => s.email.toLowerCase());
  };
  return f;
}

test('Classroom verifies both stages, distinguishes exclusions and writes only new editors once', () => {
  const { gas, ss, events } = classroomFixture();
  const preview = gas.previewMemberImport(classroom);
  assert.deepEqual([...preview.newEmails], ['new@example.test']);
  assert.deepEqual([...preview.existingEmails], [member[1]]);
  assert.deepEqual([...preview.duplicates], ['new@example.test']);
  assert.deepEqual([...preview.invalid], ['invalid']);
  assert.deepEqual(ss.writes, []);
  const result = gas.commitMemberImport({ ...classroom, confirmation: preview.confirmation });
  assert.deepEqual(events.filter(([name]) => name === 'verify'), [
    ['verify', false, 'c1', ['s1', 's2', 's3', 's4']],
    ['verify', true, 'c1', ['s1', 's2', 's3', 's4']]
  ]);
  assert.equal(result.added, 1);
  assert.equal(ss.writes.length, 1);
  assert.deepEqual(ss.writes[0].values[0].slice(1), ['new@example.test', 'g1', 'all', false]);
  assert.deepEqual(ss.getSheetByName('members').getDataRange().getValues()[1],
    ['m1', member[1], '', 'self', true]);
});

test('unavailable Classroom, changed assignments, replaced course or selection cannot be confirmed', () => {
  const { gas, ss, state } = classroomFixture();
  const { confirmation } = gas.previewMemberImport(classroom);
  for (const change of [
    { courseId: 'c2' }, { students: classroom.students.map(s => ({ ...s, id: s.id + 'x' })) },
    { emails: ['new@example.test'], students: undefined, courseId: undefined }
  ]) {
    assert.throws(() => gas.commitMemberImport({ ...classroom, confirmation, ...change }),
      { message: 'ROSTER_CHANGED' });
  }
  for (const message of ['CLASSROOM_UNAVAILABLE', 'ROSTER_CHANGED']) {
    state.classroomError = message;
    assert.throws(() => gas.previewMemberImport(classroom), { message });
    assert.throws(() => gas.commitMemberImport({ ...classroom, confirmation }), { message });
    assert.equal(state.locked, false);
  }
  assert.deepEqual(ss.writes, []);
});

test('an uncertain flush rereads while locked, reports only a code and never retries a batch', () => {
  const { gas, ss, state, events } = fixture();
  const { confirmation } = gas.previewMemberImport(pasted);
  state.failFlush = true;
  assert.throws(() => gas.commitMemberImport({ ...pasted, confirmation }), { message: 'ROSTER_CHANGED' });
  assert.deepEqual(events.slice(-4), [
    ['flush', true, 1], ['read', true, 'groups'], ['read', true, 'members'], ['release', 1]
  ]);
  assert.equal(ss.writes.length, 1);
  assert.equal(gas.listMembers(request).members.length, 3);
});
