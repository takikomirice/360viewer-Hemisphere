const assert = require('node:assert/strict');
const test = require('node:test');
const { createSession, createClock, createRoster, createClassroom } = require('./helpers/access-fixtures');

test('changing the visitor and moving time leave the installer and other fixtures alone', () => {
  const session = createSession('student@example.test', 'teacher@example.test');
  assert.equal(session.getActiveUser().getEmail(), 'student@example.test');
  session.activeEmail = '';
  assert.equal(session.getActiveUser().getEmail(), '');
  assert.equal(session.getEffectiveUser().getEmail(), 'teacher@example.test');

  const clock = createClock(0);
  clock.advance(30 * 86400000);
  assert.equal(clock.Date.now(), 30 * 86400000);
  assert.equal(new clock.Date().toISOString(), '1970-01-31T00:00:00.000Z');
  assert.equal(new clock.Date(0).getTime(), 0);
  assert.equal(createClock(0).Date.now(), 0);
});

test('roster exposes sheet snapshots and records only committed range writes', () => {
  const member = ['m1', 'student@example.test', 'g1', 'self', false];
  const roster = createRoster({ members: [member], groups: [['g1', 'Group 1', false]] });
  const sheet = roster.getSheetByName('members');
  const snapshot = sheet.getDataRange().getValues();
  assert.deepEqual(snapshot[0], ['memberId', 'email', 'groupId', 'scope', 'disabled']);
  assert.deepEqual(snapshot[1], member);
  snapshot[1][4] = true;
  assert.equal(sheet.getRange(2, 5).getValue(), false);
  assert.throws(() => sheet.getRange(2, 4, 1, 2).setValues([['all']]));
  assert.deepEqual(roster.writes, []);
  sheet.getRange(2, 4, 1, 2).setValues([['group', true]]);
  assert.deepEqual(sheet.getDataRange().getValues()[1], [...member.slice(0, 3), 'group', true]);
  assert.deepEqual(roster.writes, [{ sheet: 'members', row: 2, column: 4, values: [['group', true]] }]);
  assert.deepEqual(roster.getSheetByName('groups').getRange(2, 1, 1, 3).getValues(), [['g1', 'Group 1', false]]);
  assert.equal(createRoster().getSheetByName('members').getLastRow(), 1);
});

test('Classroom routes by course and token, retaining request history across failures', () => {
  const courses = { '': { courses: [{ id: 'c1' }], nextPageToken: 'p2' }, p2: { courses: [] } };
  const students = { c1: { '': { students: [], nextPageToken: 'p2' }, p2: new Error('denied') } };
  const classroom = createClassroom({ courses, students });
  const params = { teacherId: 'me', courseStates: ['ACTIVE'] };
  const first = classroom.Courses.list(params);
  params.pageToken = first.nextPageToken;
  assert.deepEqual(classroom.Courses.list(params), { courses: [] });
  assert.equal(classroom.calls[0].params.pageToken, undefined);
  assert.equal(classroom.Courses.Students.list('c1').nextPageToken, 'p2');
  assert.throws(() => classroom.Courses.Students.list('c1', { pageToken: 'p2' }), /denied/);
  assert.equal(classroom.calls[3].courseId, 'c1');
  assert.throws(() => classroom.Courses.Students.list('c2'), /Unexpected/);
  courses[''] = { courses: [] };
  assert.deepEqual(classroom.Courses.list({}), { courses: [] });
});
