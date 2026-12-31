const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildApp } = require('../scripts/build-app');

const root = path.resolve(__dirname, '..');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(__dirname, 'build-app-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.join(root, 'src'), path.join(dir, 'src'), { recursive: true });
  return dir;
}

test('build reproduces the distributed files from source alone, in order, on repeated runs', t => {
  const rootDir = fixture(t);
  for (let run = 0; run < 2; run++) {
    buildApp({ rootDir });
    for (const name of ['Code.js', 'app.html']) {
      const expected = fs.readFileSync(path.join(root, name), 'utf8').replace(/\r\n/g, '\n');
      const actual = fs.readFileSync(path.join(rootDir, name), 'utf8');
      assert.ok(actual === expected, `${name} differs on build ${run + 1}`);
      assert.doesNotMatch(actual, /^\/\/ @(include|section) /m);
    }
  }
});

test('check rejects missing and stale outputs without creating or rewriting them', t => {
  const rootDir = fixture(t);
  const check = () => buildApp({ rootDir, check: true });
  assert.throws(check, /Code\.js/);
  assert.equal(fs.existsSync(path.join(rootDir, 'Code.js')), false);
  buildApp({ rootDir });
  const code = path.join(rootDir, 'Code.js');
  const windowsCode = fs.readFileSync(code, 'utf8').replace(/\n/g, '\r\n');
  fs.writeFileSync(code, windowsCode);
  check();
  buildApp({ rootDir });
  assert.ok(fs.readFileSync(code, 'utf8') === windowsCode, 'preserve matching CRLF checkout');
  const app = path.join(rootDir, 'app.html');
  fs.writeFileSync(app, 'stale');
  assert.throws(check, /app\.html/);
  assert.equal(fs.readFileSync(app, 'utf8'), 'stale');
});

test('missing, duplicate and reordered includes fail before either output is written', t => {
  const rootDir = fixture(t);
  const main = path.join(rootDir, 'src/server/main.js');
  const source = fs.readFileSync(main, 'utf8');
  const access = '// @include access.js';
  const setup = '// @include setup.js';
  for (const broken of [
    source.replace(access, ''),
    source.replace(access, access + '\n' + access),
    source.replace(setup, access).replace(access, setup)
  ]) {
    fs.writeFileSync(main, broken);
    assert.throws(() => buildApp({ rootDir }), /include/);
  }
  fs.writeFileSync(main, source);
  const edit = path.join(rootDir, 'src/client/edit.js');
  fs.appendFileSync(edit, '\n// @section mode');
  assert.throws(() => buildApp({ rootDir }), /section/);
  for (const name of ['Code.js', 'app.html']) {
    assert.equal(fs.existsSync(path.join(rootDir, name)), false);
  }
});
