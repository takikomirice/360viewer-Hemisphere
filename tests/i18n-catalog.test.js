const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { buildApp } = require('../scripts/build-app');

const root = path.resolve(__dirname, '..');
const scenes = { one: '{count} scene', other: '{count} scenes' };
const photos = { one: '{count}件', other: '{count}件' };
const open = ['view.open', 'Open {name} in {place} ({name})'];
const translated = ['view.open', '{place}で{name}を開く（{name}）'];

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(__dirname, 'catalog-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.cpSync(path.join(root, 'src'), path.join(dir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src/i18n'), { recursive: true });
  return dir;
}

function writeView(dir, en, ja) {
  fs.writeFileSync(path.join(dir, 'src/i18n/view.en.json'), JSON.stringify(en));
  fs.writeFileSync(path.join(dir, 'src/i18n/view.ja.json'), JSON.stringify(ja));
}

function loadGas(dir, name) {
  const context = {};
  vm.runInNewContext(fs.readFileSync(path.join(dir, name), 'utf8'), context, { filename: name });
  return context;
}

for (const [problem, en, ja, reason] of [
  ['duplicate English ID', [open, open], [translated], /duplicate.*view.open/i],
  ['duplicate translation', [open], [translated, translated], /duplicate.*view.open/i],
  ['unknown ID', [open], [translated, ['view.extra', '追加']], /unknown.*view.extra/i],
  ['missing official ID', [open], [], /missing.*view.open/i],
  ['wrong file scope', [['edit.test', 'Test']], [['edit.test', '試験']], /view.*edit.test/i],
  ['empty ID segment', [['view..bad', 'Test']], [], /invalid.*id/i],
  ['non-array catalog', {}, [], /array/i],
  ['malformed pair', [open], [['view.open', '開く', 1]], /pair/i],
  ['blank English text', [['view.open', ' \n']], [translated], /empty.*view.open/i],
  ['empty translation', [open], [['view.open', '']], /empty.*view.open/i],
  ['blank translation', [open], [['view.open', '　\t']], /empty.*view.open/i],
  ['unclosed placeholder', [open], [['view.open', '{name} {place} {name']], /placeholder.*view.open/i],
  ['extra brace', [open], [['view.open', '{name} {place} {name}}']], /placeholder.*view.open/i],
  ['invalid placeholder in both languages', [['view.open', '{1name}']], [['view.open', '{1name}']], /placeholder/i],
  ['changed variable', [open], [['view.open', '{name} {name} {location}']], /placeholder.*view.open/i],
  ['lost repetition', [open], [['view.open', '{place} {name}']], /placeholder.*view.open/i],
  ['plural only in English', [['view.n', scenes]], [['view.n', '{count}件']], /plural.*view.n/i],
  ['plural only in Japanese', [['view.n', '{count}']], [['view.n', photos]], /plural.*view.n/i],
  ['missing form', [['view.n', scenes]], [['view.n', { one: '{count}' }]], /plural.*view.n/i],
  ['extra form', [['view.n', scenes]], [['view.n', { ...photos, zero: 'なし' }]], /plural.*view.n/i],
  ['blank form', [['view.n', scenes]], [['view.n', { ...photos, other: ' ' }]], /empty.*view.n/i],
  ['plural without count', [['view.n', { one: 'one', other: 'many' }]], [], /count.*view.n/i],
  ['changed repetition in other', [['view.n', scenes]], [['view.n', { ...photos, other: '{count} / {count}' }]], /placeholder.*view.n/i]
]) {
  test('build rejects ' + problem + ' before writing', t => {
    const rootDir = fixture(t);
    writeView(rootDir, en, ja);
    assert.throws(() => buildApp({ rootDir }), reason);
    for (const name of ['Code.js', 'Ja.js', 'app.html']) {
      assert.equal(fs.existsSync(path.join(rootDir, name)), false);
    }
  });
}

test('English runs alone and the optional Japanese pack preserves pairs, placeholders and literal text', t => {
  const rootDir = fixture(t);
  const literal = ['view.literal', '"</script>$&\n\u2028\u2029'];
  const en = [open, ['view.sceneCount', scenes], literal];
  const ja = [literal, ['view.sceneCount', photos], translated];
  writeView(rootDir, en, ja);
  buildApp({ rootDir });
  const gas = loadGas(rootDir, 'Code.js');
  assert.equal(typeof gas.getEnglishMessages_, 'function');
  assert.equal(gas.hemisphereLanguagePack_, undefined);
  const english = structuredClone(gas.getEnglishMessages_());
  const pack = structuredClone(loadGas(rootDir, 'Ja.js').hemisphereLanguagePack_());
  assert.equal(pack.language, 'ja');
  assert.equal(pack.label, '日本語');
  for (const [messages, view] of [[english, en], [pack.messages, ja]]) {
    assert.deepEqual(messages.filter(([id]) => id.startsWith('view.')), view);
    const ids = new Map(messages);
    for (const id of ['common.cancel', 'edit.preview', 'edit.manage.members', 'server.setup']) {
      assert.ok(ids.has(id), id);
    }
  }
});

test('GAS validation permits only missing entries when explicitly requested', t => {
  const rootDir = fixture(t);
  buildApp({ rootDir });
  const { validateI18nMessages_ } = loadGas(rootDir, 'Code.js');
  assert.equal(typeof validateI18nMessages_, 'function');
  const en = [open, ['view.sceneCount', scenes]];
  assert.throws(() => validateI18nMessages_(en, [translated]), /missing.*view.sceneCount/i);
  validateI18nMessages_(en, [translated], true);
  assert.throws(() => validateI18nMessages_(en, [translated, translated], true), /duplicate/i);
  assert.throws(() => validateI18nMessages_(en, [['view.extra', '追加']], true), /unknown/i);
  assert.throws(() => validateI18nMessages_(en, [['view.open', '{name}']], true), /placeholder/i);
});
