const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { verifyGasSource } = require('../scripts/verify-gas-source');

const baseFiles = [
  'appsscript.json', 'Code.js', 'Index.html', 'Styles.html', 'App.html'
];
const pack = "function hemisphereLanguagePack_() { return {language:'ja',label:'日本語',messages:[]}; }";

function fixture(t) {
  const reference = fs.mkdtempSync(path.join(__dirname, 'verify-gas-'));
  t.after(() => fs.rmSync(reference, { recursive: true, force: true }));
  const downloaded = path.join(reference, 'downloaded');
  const script = path.join(reference, 'scripts', 'verify-gas-source.js');
  fs.mkdirSync(downloaded);
  fs.mkdirSync(path.dirname(script));
  fs.copyFileSync(require.resolve('../scripts/verify-gas-source'), script);
  for (const name of baseFiles) {
    fs.writeFileSync(path.join(reference, name), name + '\n');
    fs.writeFileSync(path.join(downloaded, name), '\uFEFF' + name + '\r\n  ');
  }
  const run = (...args) => spawnSync(process.execPath, [script, downloaded, ...args], { encoding: 'utf8' });
  return { reference, downloaded, run };
}

test('installation and pack verification guides use the current file counts', () => {
  const docs = path.resolve(__dirname, '../docs');
  const migration = fs.readFileSync(path.join(docs, 'member-migration.md'), 'utf8');
  const packs = fs.readFileSync(path.join(docs, 'localization/README.md'), 'utf8');
  assert.match(migration, /5本.*6本/);
  assert.match(packs, /5, 6 and 5 `match`/);
  assert.match(packs, /`match`.*5件.*6件.*5件/);
});

test('English-only references match exactly five files and report each missing or changed file', t => {
  const { reference, downloaded, run } = fixture(t);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.trim().split(/\r?\n/).sort(), baseFiles.map(name => 'match: ' + name).sort());
  for (const name of baseFiles) {
    const file = path.join(downloaded, name);
    fs.unlinkSync(file);
    const failures = verifyGasSource(reference, downloaded).filter(result => result.status !== 'match');
    assert.deepEqual(failures, [{ name, status: 'missing' }]);
    fs.copyFileSync(path.join(reference, name), file);
  }
  fs.writeFileSync(path.join(downloaded, 'Code.js'), 'changed');
  const broken = run();
  assert.equal(broken.status, 1);
  assert.match(broken.stdout, /different: Code\.js/);
});

test('downloaded HTML filenames must match the template case even on Windows', t => {
  const { reference, downloaded } = fixture(t);
  const renamed = path.join(downloaded, 'renaming.html');
  fs.renameSync(path.join(downloaded, 'Index.html'), renamed);
  fs.renameSync(renamed, path.join(downloaded, 'index.html'));
  const failures = verifyGasSource(reference, downloaded).filter(file => file.status !== 'match');
  assert.deepEqual(failures, [{ name: 'Index.html', status: 'missing' }]);
});

test('the two old diagnostic files are reported as redundant in a new distribution', t => {
  const { reference, downloaded } = fixture(t);
  const oldFiles = ['delivery-lab.html', 'progressive-client.html'];
  for (const name of oldFiles) fs.writeFileSync(path.join(downloaded, name), 'old');
  const failures = verifyGasSource(reference, downloaded).filter(file => file.status !== 'match');
  assert.deepEqual(failures, oldFiles.map(name => ({ name, status: 'unexpected' })));
});

test('default verification follows the reference pack in both directions', t => {
  const { reference, downloaded, run } = fixture(t);
  fs.writeFileSync(path.join(downloaded, 'Ja.js'), pack);
  const extra = run();
  assert.equal(extra.status, 1);
  assert.match(extra.stdout, /unexpected: Ja\.js/);
  fs.writeFileSync(path.join(reference, 'Ja.js'), pack);
  const matched = run();
  assert.equal(matched.status, 0, matched.stderr);
  assert.match(matched.stdout, /match: Ja\.js/);
  fs.unlinkSync(path.join(downloaded, 'Ja.js'));
  const missing = run();
  assert.equal(missing.status, 1);
  assert.match(missing.stdout, /missing: Ja\.js/);
});

test('--pack=none accepts five files even with a reference pack and rejects a leftover pack', t => {
  const { reference, downloaded, run } = fixture(t);
  fs.writeFileSync(path.join(reference, 'Ja.js'), pack);
  const english = run('--pack=none');
  assert.equal(english.status, 0, english.stderr);
  assert.doesNotMatch(english.stdout, /Ja\.js/);
  fs.writeFileSync(path.join(downloaded, 'Ja.js'), pack);
  const extra = run('--pack=none');
  assert.equal(extra.status, 1);
  assert.match(extra.stdout, /unexpected: Ja\.js/);
});

test('--pack=ja requires a reference pack and a matching downloaded pack', t => {
  const { reference, downloaded, run } = fixture(t);
  fs.writeFileSync(path.join(downloaded, 'Ja.js'), pack);
  const missingReference = run('--pack=ja');
  assert.equal(missingReference.status, 1);
  assert.match(missingReference.stderr, /Ja\.js/);
  fs.unlinkSync(path.join(downloaded, 'Ja.js'));
  fs.writeFileSync(path.join(reference, 'Ja.js'), pack);
  const missing = run('--pack=ja');
  assert.equal(missing.status, 1);
  assert.match(missing.stdout, /missing: Ja\.js/);
  fs.writeFileSync(path.join(downloaded, 'Ja.js'), 'throw new Error("never execute downloads");');
  const changed = run('--pack=ja');
  assert.equal(changed.status, 1);
  assert.match(changed.stdout, /different: Ja\.js/);
  fs.writeFileSync(path.join(downloaded, 'Ja.js'), '\uFEFF' + pack + '\r\n');
  const matched = run('--pack=ja');
  assert.equal(matched.status, 0, matched.stderr);
  assert.match(matched.stdout, /match: Ja\.js/);
});

test('invalid, duplicate and extra arguments fail with usage information', t => {
  const { run } = fixture(t);
  for (const args of [['--pack=fr'], ['--pack='], ['--unknown'], ['--pack=none', '--pack=ja'], ['extra']]) {
    const result = run(...args);
    assert.equal(result.status, 1, args.join(' '));
    assert.match(result.stderr, /Usage:.*--pack=none.*--pack=ja/);
  }
});
