/**
 * Return candidates only after fetching every page. API exceptions may contain personal information.
 * An empty list may omit the repeated field entirely.
 */
function readClassroomPages_(key, options, list, project) {
  const result = [];
  const ids = new Set();
  const tokens = new Set();
  try {
    // Access the optional advanced service only when reading data after authorization.
    const courses = Classroom.Courses;
    while (true) {
      const page = list(courses, options);
      if (!page || typeof page !== 'object' || Array.isArray(page) || page.error) throw new Error();
      const items = page[key] === undefined ? [] : page[key];
      if (!Array.isArray(items)) throw new Error();
      for (const item of items) {
        const candidate = project(item);
        const id = candidate.id;
        if (typeof id !== 'string' || !id.trim() || ids.has(id)) throw new Error();
        ids.add(id);
        result.push(candidate);
      }
      const token = page.nextPageToken;
      if (token === undefined || token === '') return result;
      if (typeof token !== 'string' || tokens.has(token)) throw new Error();
      tokens.add(token);
      options.pageToken = token;
    }
  } catch (error) {
    throw new Error('CLASSROOM_UNAVAILABLE');
  }
}

function listClassroomCourses(payload) {
  requireAction_('classroom.read', payload);
  const courses = readClassroomPages_('courses', {
    teacherId: 'me',
    courseStates: ['ACTIVE'],
    fields: 'nextPageToken,courses(id,name,section)'
  }, (api, options) => api.list(options), course => ({
    id: course.id,
    name: course.name || '',
    section: course.section || ''
  }));
  return { courses };
}

function listClassroomStudents(payload) {
  const { courses } = listClassroomCourses(payload);
  const courseId = payload && payload.courseId;
  if (!courses.some(course => course.id === courseId)) throw new Error('ROSTER_CHANGED');

  const students = readClassroomPages_('students', {
    fields: 'nextPageToken,students(userId,profile(name(fullName),emailAddress))'
  }, (api, options) => api.Students.list(courseId, options), student => {
    const profile = student.profile;
    const candidate = { id: student.userId, name: profile.name?.fullName || '' };
    const address = typeof profile.emailAddress === 'string' ? profile.emailAddress.trim() : '';
    if (/^[-+']/.test(address)) {
      // Replace only the first character to preserve length during validation. Never use the replacement for candidates or registration.
      if (!normalizeMemberEmail_('a' + address.slice(1))) throw new Error();
      return { ...candidate, email: address.toLowerCase(), unsupported: true };
    }
    const email = normalizeMemberEmail_(address);
    if (!email) throw new Error();
    return { ...candidate, email };
  });
  return { students };
}

/** Recheck teaching assignments, enrollment and email at both registration preview and confirmation. */
function verifiedClassroomEmails_(payload) {
  const { students } = listClassroomStudents(payload);
  const selected = payload.students;
  if (!Array.isArray(selected) || !selected.length) throw new Error('ROSTER_CHANGED');
  const remaining = new Map(students.filter(student => !student.unsupported)
    .map(student => [student.id, student.email]));
  const emails = [];
  for (const item of selected) {
    const email = item && remaining.get(item.id);
    if (!email || typeof item.email !== 'string' || normalizeMemberEmail_(item.email) !== email) {
      throw new Error('ROSTER_CHANGED');
    }
    remaining.delete(item.id);
    emails.push(email);
  }
  return emails;
}
