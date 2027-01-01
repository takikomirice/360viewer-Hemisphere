// Each fixture belongs to one test. Pass only the required services to the GAS VM.
function createSession(activeEmail = '', effectiveEmail = 'installer@example.test') {
  return {
    activeEmail,
    effectiveEmail,
    getActiveUser() { return { getEmail: () => this.activeEmail }; },
    getEffectiveUser() { return { getEmail: () => this.effectiveEmail }; }
  };
}

function createClock(now = Date.UTC(2027, 0, 1)) {
  return {
    Date: class extends Date {
      constructor(...args) { super(...(args.length ? args : [now])); }
      static now() { return now; }
    },
    advance(ms) { now += ms; }
  };
}

// Seed rows exclude the header. Use as a spreadsheet, e.g. getActiveSpreadsheet: () => roster.
function createRoster({ members = [], groups = [] } = {}) {
  const writes = [];
  function makeSheet(name, header, seed) {
    const rows = [header, ...structuredClone(seed)];
    function getRange(row, column, height = 1, width = 1) {
      if (Math.min(row, column, height, width) < 1) throw new Error('Invalid sheet range');
      return {
        getValues() {
          return Array.from({ length: height }, (_, y) =>
            Array.from({ length: width }, (_, x) => rows[row - 1 + y]?.[column - 1 + x] ?? ''));
        },
        getValue() { return this.getValues()[0][0]; },
        getFormulas() { return Array.from({ length: height }, () => Array(width).fill('')); },
        setNumberFormat() { return this; },
        setValues(values) {
          if (values.length !== height || values.some(line => line.length !== width)) {
            throw new Error('Values do not match sheet range');
          }
          values.forEach((line, y) => {
            const target = rows[row - 1 + y] ??= [];
            line.forEach((value, x) => { target[column - 1 + x] = value; });
          });
          writes.push({ sheet: name, row, column, values: structuredClone(values) });
          return this;
        },
        setValue(value) { return this.setValues([[value]]); }
      };
    }
    return {
      getName: () => name,
      getLastRow: () => rows.length,
      getLastColumn: () => header.length,
      getDataRange: () => getRange(1, 1, rows.length, header.length),
      getRange,
      appendRow(values) { getRange(rows.length + 1, 1, 1, values.length).setValues([values]); return this; }
    };
  }
  const sheets = {
    members: makeSheet('members', ['memberId', 'email', 'groupId', 'scope', 'disabled'], members),
    groups: makeSheet('groups', ['groupId', 'name', 'disabled'], groups)
  };
  return { writes, getSheetByName: name => Object.hasOwn(sheets, name) ? sheets[name] : null };
}

// courses[token] and students[courseId][token] hold API responses or errors. '' is page one.
function createClassroom({ courses = {}, students = {} } = {}) {
  const calls = [];
  function readPage(method, pages, params = {}, courseId) {
    calls.push({ method, courseId, params: structuredClone(params) });
    const token = params.pageToken ?? '';
    if (!pages || !Object.hasOwn(pages, token)) throw new Error('Unexpected ' + method + ' page');
    const page = pages[token];
    if (page instanceof Error) throw page;
    return structuredClone(page);
  }
  return {
    calls,
    Courses: {
      list: params => readPage('Courses.list', courses, params),
      Students: {
        list: (id, params) => readPage('Courses.Students.list', students[id], params, id)
      }
    }
  };
}

module.exports = { createSession, createClock, createRoster, createClassroom };
