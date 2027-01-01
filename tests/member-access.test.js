const assert = require('node:assert/strict');
const test = require('node:test');
const { createMemberApp, installer } = require('./helpers/member-app');
const { createClassroom } = require('./helpers/access-fixtures');

const student = 'student@example.test';
const seed = { members: [['m1', student, '', 'self', false]] };
const selection = { courseId: 'course', students: [{ id: 's1', email: student }] };

function school() {
  const app = createMemberApp();
  const courses = { '': { courses: [{ id: 'course', name: 'Course' }] } };
  const profile = { name: { fullName: 'Example' }, emailAddress: student };
  const page = { students: [{ userId: 's1', profile }] };
  app.gas.Classroom = createClassroom({ courses, students: { course: { '': page } } });
  return { ...app, courses, profile };
}

test('anonymous public config works without a container UI, identities or roster reads', () => {
  const { gas, state } = createMemberApp(seed);
  gas.Session = gas.Drive = gas.Classroom = undefined;
  assert.deepEqual({ ...gas.getConfig('public') }, {
    imageUrl: 'https://pannellum.org/images/alma.jpg', execUrl: ''
  });
  assert.deepEqual(state.reads, ['config']);
});

test('entry discloses only controls and an opaque marker, never identity or the roster', () => {
  const { gas, session } = createMemberApp(seed);
  const owner = gas.getEditAccess_();
  assert.ok(owner.actorKey);
  assert.deepEqual({ ...owner }, { canEdit: true, canManage: true, actorKey: owner.actorKey });
  session.activeEmail = student;
  const editor = gas.getEditAccess_();
  assert.deepEqual({ ...editor }, { canEdit: true, canManage: false, actorKey: editor.actorKey });
  assert.ok(editor.actorKey && editor.actorKey !== owner.actorKey);
  // A random marker can contain "m1" as a substring.
  assert.doesNotMatch(JSON.stringify([owner, editor]), /@example|"(?:m1|self)"/);
  for (const id of ['', 'unknown@example.test']) {
    session.activeEmail = id;
    assert.deepEqual({ ...gas.getEditAccess_() }, { canEdit: false, canManage: false, actorKey: '' });
  }
});

test('only enumerated actions work and account checks never rely on client role or old keys', () => {
  const { gas, session, roster } = createMemberApp(seed);
  const owner = { __actor: gas.getEditAccess_().actorKey };
  assert.throws(() => gas.requireAction_('constructor', owner), /EDIT_FORBIDDEN/);
  for (const payload of [{}, { ...owner, editKey: '' }, { ...owner, __editToken: 'old' }]) {
    assert.throws(() => gas.requireAction_('saveHotspot', payload), /EDIT_FORBIDDEN/);
  }
  session.activeEmail = student;
  assert.throws(() => gas.requireAction_('saveHotspot', owner), /ACCOUNT_CHANGED/);
  const editor = { __actor: gas.getEditAccess_().actorKey, canManage: true, role: 'owner', email: installer };
  assert.equal(gas.requireAction_('saveHotspot', editor).memberId, 'm1');
  assert.throws(() => gas.requireAction_('deleteImageFile', editor), /OWNER_ONLY/);
  for (const name of ['listMembers', 'previewMemberImport', 'commitMemberImport', 'updateMember',
    'updateGroup', 'listClassroomCourses', 'listClassroomStudents']) {
    assert.throws(() => gas[name](editor), /OWNER_ONLY/, name);
  }
  session.activeEmail = 'unregistered@example.test';
  assert.throws(() => gas.requireAction_('saveHotspot', editor), /ACCOUNT_CHANGED/);
  session.activeEmail = '';
  assert.throws(() => gas.requireAction_('saveHotspot', editor), /IDENTITY_UNAVAILABLE/);
  assert.deepEqual(roster.writes, []);
});

for (const operation of ['list', 'openById', 'getDeveloperMetadata']) {
  test(`a failed ${operation} blocks writes but only the same visitor may keep a private draft`, () => {
    const { gas, session, roster, state, parent } = createMemberApp(seed);
    session.activeEmail = student;
    const draft = { __actor: gas.getEditAccess_().actorKey };
    const service = { list: gas.Drive.Permissions, openById: gas.SpreadsheetApp, getDeveloperMetadata: parent }[operation];
    const original = service[operation];
    service[operation] = () => { throw Error('temporary failure'); };
    assert.throws(() => gas.saveHotspot(draft), { message: 'ACCESS_CHECK_FAILED' });
    assert.equal(gas.getEditAccess_().canEdit, false);
    assert.equal(gas.getEditAccess_().actorKey, '');
    session.activeEmail = installer;
    assert.throws(() => gas.saveHotspot(draft), { message: 'ACCOUNT_CHANGED' });
    session.activeEmail = '';
    assert.throws(() => gas.saveHotspot(draft), { message: 'IDENTITY_UNAVAILABLE' });
    session.activeEmail = student;
    service[operation] = original;
    assert.equal(gas.requireAction_('saveHotspot', draft).role, 'editor');
    assert.equal(state.locked, false);
    assert.deepEqual(roster.writes, []);
  });
}

for (const operation of ['openById', 'getDeveloperMetadata']) {
  test(`a one-off ${operation} failure after authorization blocks the roster without revoking the account`, () => {
    const { gas, parent, roster } = createMemberApp(seed);
    const owner = { __actor: gas.getEditAccess_().actorKey };
    const service = operation === 'openById' ? gas.SpreadsheetApp : parent;
    const original = service[operation];
    let calls = 0;
    service[operation] = (...args) => {
      if (++calls === 2) throw Error('transient error after authorization');
      return original(...args);
    };
    assert.throws(() => gas.listMembers(owner), { message: 'ACCESS_CHECK_FAILED' });
    assert.equal(gas.listMembers(owner).members.length, 1);
    assert.deepEqual(roster.writes, []);
  });
}

test('a roster read outage at save time is distinguishable from a malformed or missing roster', () => {
  const { gas, session, state, roster } = createMemberApp(seed);
  session.activeEmail = student;
  const payload = { __actor: gas.getEditAccess_().actorKey };
  const sheet = roster.getSheetByName('members');
  const read = sheet.getDataRange;
  state.onLock = () => { sheet.getDataRange = () => { throw Error('service outage'); }; };
  assert.throws(() => gas.saveHotspot(payload), { message: 'ACCESS_CHECK_FAILED' });
  assert.equal(state.locked, false);
  assert.equal(gas.getEditAccess_().canEdit, false);
  assert.deepEqual(roster.writes, []);
  sheet.getDataRange = read;
  assert.equal(gas.requireAction_('saveHotspot', payload).role, 'editor');
  sheet.getRange(1, 1).setValue('invalid');
  assert.throws(() => gas.requireAction_('saveHotspot', payload), { message: 'IDENTITY_UNAVAILABLE' });
});

for (const email of ["o'neil@example.test", "trail'@example.test"]) {
  test(`Classroom and paste preserve the identity of ${email}`, () => {
    const { gas, profile, session } = school();
    const owner = { __actor: gas.getEditAccess_().actorKey };
    profile.emailAddress = email;
    const source = { ...owner, courseId: 'course', students: [{ id: 's1', email }] };
    const { confirmation } = gas.previewMemberImport(source);
    gas.commitMemberImport({ ...source, confirmation });
    assert.deepEqual([...gas.previewMemberImport({ ...owner, emails: [email] }).existingEmails], [email]);
    session.activeEmail = email;
    assert.equal(gas.resolveActor_().role, 'editor');
  });
}

test('a member row for the installer invalidates the roster rather than creating a second role', () => {
  const { gas, roster, session } = createMemberApp(seed);
  roster.getSheetByName('members').appendRow(['m2', installer, '', 'self', true]);
  assert.equal(gas.resolveActor_().role, 'viewer');
  session.activeEmail = student;
  assert.equal(gas.resolveActor_().role, 'viewer');
});

test('Classroom preview and commit write only selected new editors and recheck the current roster', () => {
  const { gas, roster, session } = school();
  const owner = { __actor: gas.getEditAccess_().actorKey };
  const plan = gas.previewMemberImport({ ...owner, ...selection });
  assert.deepEqual([...plan.newEmails], [student]);
  assert.deepEqual(roster.writes, []);
  const saved = gas.commitMemberImport({ ...owner, ...selection, confirmation: plan.confirmation });
  assert.equal(saved.added, 1);
  assert.equal(roster.writes.length, 1);
  assert.deepEqual(roster.writes[0].values[0].slice(1), [student, '', 'self', false]);
  assert.equal(gas.Classroom.calls.length, 4);
  const again = gas.previewMemberImport({ ...owner, emails: [student, installer, student, 'invalid'] });
  assert.deepEqual([...again.existingEmails], [student, installer]);
  assert.deepEqual([...again.duplicates], [student]);
  assert.deepEqual([...again.invalid], ['invalid']);
  session.activeEmail = student;
  const editor = { __actor: gas.getEditAccess_().actorKey };
  session.activeEmail = installer;
  const group = gas.updateGroup({ ...owner, revision: saved.revision, name: '班' });
  const update = gas.updateMember({ ...owner, revision: group.revision, memberId: saved.members[0].memberId,
    groupId: group.groups[0].groupId, scope: 'group' });
  session.activeEmail = student;
  assert.equal(gas.requireAction_('updateHotspot', editor).scope, 'group');
  session.activeEmail = installer;
  gas.updateGroup({ ...owner, revision: update.revision, groupId: group.groups[0].groupId, disabled: true });
  session.activeEmail = student;
  assert.throws(() => gas.requireAction_('saveHotspot', editor), /EDIT_FORBIDDEN/);
});

for (const [change, code, mutate] of [
  ['account', 'ACCOUNT_CHANGED', app => { app.session.activeEmail = student; }],
  ['deployer', 'IDENTITY_UNAVAILABLE', app => { app.session.effectiveEmail = student; }],
  ['assignment', 'ROSTER_CHANGED', app => { app.courses[''].courses = []; }],
  ['student email', 'ROSTER_CHANGED', app => { app.profile.emailAddress = installer; }],
  ['service', 'CLASSROOM_UNAVAILABLE', app => { delete app.gas.Classroom; }]
]) {
  test('no writes after change while waiting for the lock: ' + change, () => {
    const app = school();
    const { gas, roster, state } = app;
    const request = { ...selection, __actor: gas.getEditAccess_().actorKey };
    const { confirmation } = gas.previewMemberImport(request);
    state.onLock = () => mutate(app);
    assert.throws(() => gas.commitMemberImport({ ...request, confirmation }), { message: code });
    assert.deepEqual(roster.writes, []);
    assert.equal(state.locked, false);
  });
}
