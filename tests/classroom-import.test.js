const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createClassroom, createRoster } = require('./helpers/access-fixtures');

const source = fs.readFileSync(path.join(__dirname, '../src/server/classroom.js'), 'utf8');
const selection = {
  __actor: 'current', courseId: 'c2',
  students: [{ id: 's2', email: 'B@example.test' }, { id: 's1', email: 'a@example.test' }]
};

function setup(t) {
  const courses = {
    '': { courses: [{ id: 'c1', name: 'History', enrollmentCode: 'private' }], nextPageToken: 'next' },
    next: { courses: [{ id: 'c2', name: 'History', section: '2' }] }
  };
  const pages = {
    '': {
      students: [{ userId: 's1', profile: { name: { fullName: 'A' }, emailAddress: 'A@example.test', photoUrl: 'private' } }],
      nextPageToken: 'next'
    },
    next: { students: [{ userId: 's2', profile: { emailAddress: 'b@example.test' } }] }
  };
  const classroom = createClassroom({ courses, students: { c2: pages } });
  const roster = createRoster();
  const logs = [];
  const api = vm.createContext({
    Classroom: classroom,
    getTourSpreadsheet_: () => roster,
    SpreadsheetApp: { getActiveSpreadsheet: () => roster },
    console: { log: (...args) => logs.push(args), error: (...args) => logs.push(args) },
    Logger: { log: (...args) => logs.push(args) },
    requireAction_(action, payload) {
      assert.equal(action, 'classroom.read');
      if (payload.__actor !== 'current') throw new Error('ACCOUNT_CHANGED');
      return { role: 'owner', memberId: 'owner', groupId: '', scope: 'all' };
    },
    normalizeMemberEmail_(value) {
      return typeof value === 'string' && /^[^\s@]+@[^\s@]+$/.test(value) ? value.toLowerCase() : '';
    }
  });
  t.after(() => {
    assert.deepEqual(roster.writes, []);
    assert.deepEqual(logs, []);
  });
  vm.runInContext(source, api, { timeout: 1000 });
  return { api, calls: classroom.calls, courses, pages };
}

test('only active courses taught by me are requested, with minimal fields on every page', t => {
  const { api, calls } = setup(t);
  assert.deepEqual(structuredClone(api.listClassroomCourses(selection)), { courses: [
    { id: 'c1', name: 'History', section: '' }, { id: 'c2', name: 'History', section: '2' }
  ] });
  const params = { teacherId: 'me', courseStates: ['ACTIVE'], fields: 'nextPageToken,courses(id,name,section)' };
  assert.deepEqual(calls.map(call => call.params), [params, { ...params, pageToken: 'next' }]);
});

test('unsupported leading punctuation cannot block other students or be forced into a selection', t => {
  const { api, pages } = setup(t);
  const email = '-student@example.test';
  pages.next.students[0].profile.emailAddress = email;
  const normalize = api.normalizeMemberEmail_;
  api.normalizeMemberEmail_ = value => /^-/.test(value) ? '' : normalize(value);
  const { students } = api.listClassroomStudents(selection);
  assert.equal(students[1].unsupported, true);
  assert.deepEqual([...api.verifiedClassroomEmails_({ ...selection, students: [students[0]] })], ['a@example.test']);
  assert.throws(() => api.verifiedClassroomEmails_({ ...selection, students: [{ id: 's2', email }] }),
    { message: 'ROSTER_CHANGED' });
});

test('student listing rechecks teaching, follows every page and omits private profile fields', t => {
  const { api, calls } = setup(t);
  assert.deepEqual(structuredClone(api.listClassroomStudents(selection)), { students: [
    { id: 's1', name: 'A', email: 'a@example.test' }, { id: 's2', name: '', email: 'b@example.test' }
  ] });
  assert.deepEqual(calls.map(call => call.method), ['Courses.list', 'Courses.list', 'Courses.Students.list', 'Courses.Students.list']);
  const params = { fields: 'nextPageToken,students(userId,profile(name(fullName),emailAddress))' };
  assert.deepEqual(calls.slice(2).map(call => [call.courseId, call.params]), [
    ['c2', params], ['c2', { ...params, pageToken: 'next' }]
  ]);
});

test('no service or Classroom scope in a standard install, and missing service fails only on demand', t => {
  const manifest = require('../appsscript.json');
  const services = manifest.dependencies.enabledAdvancedServices;
  assert.ok(services.some(s => s.serviceId === 'drive' && s.version === 'v3'));
  assert.ok(!services.some(s => s.serviceId === 'classroom'));
  assert.ok(!manifest.oauthScopes?.some(scope => scope.includes('/auth/classroom.')));
  const { api } = setup(t);
  delete api.Classroom;
  vm.runInContext(source, api);
  assert.throws(() => api.listClassroomCourses(selection), { message: 'CLASSROOM_UNAVAILABLE' });
  assert.throws(() => api.verifiedClassroomEmails_(selection), { message: 'CLASSROOM_UNAVAILABLE' });
});

test('the owner guard runs before any API call and preserves its error code at every entry', t => {
  const { api, calls } = setup(t);
  for (const call of [api.listClassroomCourses, api.listClassroomStudents, api.verifiedClassroomEmails_]) {
    assert.throws(() => call({ ...selection, role: 'owner', __actor: 'other' }), { message: 'ACCOUNT_CHANGED' });
  }
  assert.deepEqual(calls, []);
});

test('a course outside my list is rejected before requesting its students', t => {
  const { api, calls } = setup(t);
  assert.throws(() => api.listClassroomStudents({ ...selection, courseId: 'other' }), { message: 'ROSTER_CHANGED' });
  assert.ok(calls.every(call => call.method === 'Courses.list'));
});

test('empty Classroom lists can omit their repeated field, but no selection is inferred', t => {
  const { api, courses, pages } = setup(t);
  pages[''] = {};
  assert.deepEqual(structuredClone(api.listClassroomStudents(selection)), { students: [] });
  assert.throws(() => api.verifiedClassroomEmails_(selection), { message: 'ROSTER_CHANGED' });
  courses[''] = {};
  assert.deepEqual(structuredClone(api.listClassroomCourses(selection)), { courses: [] });
});

test('verification returns only chosen emails in selection order, normalized from the current roster', t => {
  const { api } = setup(t);
  assert.deepEqual([...api.verifiedClassroomEmails_(selection)], ['b@example.test', 'a@example.test']);
  assert.deepEqual([...api.verifiedClassroomEmails_({ ...selection, students: [selection.students[1]] })], ['a@example.test']);
});

test('later failures block even a course and selection already found on the first pages', t => {
  const { api, courses, pages, calls } = setup(t);
  const first = { ...selection, students: [selection.students[1]] };
  courses[''].courses = courses.next.courses;
  courses.next = new Error('incomplete courses');
  assert.throws(() => api.verifiedClassroomEmails_(first), { message: 'CLASSROOM_UNAVAILABLE' });
  assert.ok(calls.every(call => call.method === 'Courses.list'));
  courses.next = {};
  pages.next = new Error('incomplete students');
  assert.throws(() => api.listClassroomStudents(first), { message: 'CLASSROOM_UNAVAILABLE' });
  assert.throws(() => api.verifiedClassroomEmails_(first), { message: 'CLASSROOM_UNAVAILABLE' });
  pages.next = { error: { code: 403, message: 'private' } };
  assert.throws(() => api.verifiedClassroomEmails_(first), { message: 'CLASSROOM_UNAVAILABLE' });
});

test('duplicate, missing, malformed and mismatched selections cannot be imported', t => {
  const { api } = setup(t);
  const [b, a] = selection.students;
  for (const students of [[], undefined, [null], [a, a], [a, { id: 's2' }], [a, { ...b, email: a.email }],
    [{ ...a, id: 'unknown' }], [{ ...a, id: ['s1'] }], [{ ...a, email: [a.email] }]]) {
    assert.throws(() => api.verifiedClassroomEmails_({ ...selection, students }), { message: 'ROSTER_CHANGED' });
  }
});

for (const [change, mutate] of [
  ['teacher reassignment', ({ courses }) => { courses.next.courses = []; }],
  ['student removal', ({ pages }) => { pages.next.students = []; }],
  ['address change', ({ pages }) => { pages.next.students[0].profile.emailAddress = 'new@example.test'; }]
]) {
  test('verification after preview rejects ' + change, t => {
    const fixture = setup(t);
    const { api, calls } = fixture;
    assert.equal(api.verifiedClassroomEmails_(selection).length, 2);
    calls.length = 0;
    mutate(fixture);
    assert.throws(() => api.verifiedClassroomEmails_(selection), { message: 'ROSTER_CHANGED' });
    if (change === 'teacher reassignment') assert.ok(calls.every(call => call.method === 'Courses.list'));
  });
}

for (const [failure, mutate] of [
  ['permission denied', ({ courses }) => { courses[''] = new Error('denied for private@example.test'); }],
  ['second course page failed', ({ courses }) => { courses.next = new Error('API error'); }],
  ['second student page failed', ({ pages }) => { pages.next = new Error('API error'); }],
  ['duplicate course ID', ({ courses }) => { courses.next.courses.push({ id: 'c1' }); }],
  ['duplicate student ID', ({ pages }) => { pages.next.students[0].userId = 's1'; }],
  ['missing student ID', ({ pages }) => { delete pages.next.students[0].userId; }],
  ['missing email', ({ pages }) => { delete pages.next.students[0].profile.emailAddress; }],
  ['invalid email', ({ pages }) => { pages.next.students[0].profile.emailAddress = 'unknown'; }],
  ['invalid response', ({ pages }) => { pages.next = null; }],
  ['malformed list', ({ pages }) => { pages.next.students = {}; }],
  ['malformed token', ({ pages }) => { pages.next.nextPageToken = 42; }],
  ['repeated course page token', ({ courses }) => { courses.next = { nextPageToken: 'next' }; }],
  ['cyclic student page tokens', ({ pages }) => {
    pages.next = { nextPageToken: 'third' };
    pages.third = { nextPageToken: 'next' };
  }]
]) {
  test('never returns a partial roster on ' + failure, t => {
    const fixture = setup(t);
    const { api, calls } = fixture;
    assert.equal(api.verifiedClassroomEmails_(selection).length, 2);
    calls.length = 0;
    mutate(fixture);
    api.selection = selection;
    assert.throws(() => vm.runInContext('verifiedClassroomEmails_(selection)', api, { timeout: 500 }),
      { message: 'CLASSROOM_UNAVAILABLE' });
    assert.ok(calls.length <= 5);
  });
}
