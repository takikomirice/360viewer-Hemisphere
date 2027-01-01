const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createI18n, japaneseText, japaneseAttribute } = require('./helpers/i18n');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const catalog = new Map(['common', 'view', 'edit', 'server']
  .flatMap(section => JSON.parse(read('src/i18n/' + section + '.en.json'))));

// Source inputs only. The generated app.html also contains the audio vendor,
// and neither mock content nor stored sheet values are application labels.
const attributes = ['title', 'aria-label', 'placeholder', 'alt'];
const hasWords = text => /\p{L}/u.test(text.replace(/&(?:\w+|#\d+);/g, ''));
const blank = text => text.replace(/[^\n]/g, ' ');
const clientOutputs = [
  /\.(textContent|innerText|title|placeholder|alt)\s*=(?!=)\s*/g,
  /\b(showToast|showLoadError|showSingleImageDeliveryError)\s*\(\s*/g,
  /\.setAttribute\(\s*['"](aria-label|title|placeholder|alt)['"]\s*,\s*/g,
  /\b(I18n\.bind)\([^,]+,\s*/g
];
const sheetOutputs = [/\.(addItem|createMenu|alert|prompt|toast)\s*\(\s*/g];

function fixedText(tag, value) {
  if (tag === '<title>') return value === catalog.get('common.title');
  if (tag.includes('class="topbar-title"')) return value === 'Hemisphere';
  if (tag.includes('class="hae-file-card-formats"')) return value === 'M4A / MP3 / WAV';
  if (tag.startsWith('<option')) {
    return (tag.includes('lang="ja"') && value === '日本語') ||
      (tag.includes('lang="en"') && value === 'English') ||
      (tag.includes('value="wifi"') && value === 'Wi-Fi');
  }
  return tag === '<span>' && ['URL', 'QR'].includes(value);
}

function inspectScript(source, server, check, report) {
  const js = source.replace(/(?:^|\s)\/\/[^\n]*|\/\*[\s\S]*?\*\//gm, blank);
  // Include IDs in lookup maps and ternaries, as well as direct calls.
  for (const match of js.matchAll(/(\b(?:I18n\.)?t\s*\(\s*)?(["'\x60])([\w.]+)\2/g)) {
    const [, call, , id] = match;
    if (!call && !/^(common|view|edit|server)(\.\w+)+$/.test(id)) continue;
    let params;
    if (call) {
      const tail = js.slice(match.index + match[0].length).trimStart();
      if (/^(?:\)|,\s*(?:null|undefined)?\s*\))/.test(tail)) params = '';
      else params = tail.match(/^,\s*(\{[^}]*\})/)?.[1];
    }
    check(match.index, id, params ?? null);
  }
  for (const pattern of server ? sheetOutputs : clientOutputs) {
    for (const match of js.matchAll(pattern)) {
      const target = match[1];
      const tail = js.slice(match.index + match[0].length);
      const literal = tail.match(/^(?:\(\)\s*=>\s*)?(?:[\w.]+\s*\?\s*)?(["'\x60])([^\n]*?)\1/);
      if (!literal || (target === 'createMenu' && literal[2] === 'Hemisphere')) continue;
      const text = literal[1] === '\x60' ? literal[2].replace(/\$\{[^}]*\}/g, '') : literal[2];
      if (hasWords(text)) report(match.index, 'untranslated ' + target);
    }
  }
  for (const match of js.matchAll(/\.innerHTML\s*=\s*[^;\n]*\bI18n\.t\(/g)) {
    report(match.index, 'translation in innerHTML');
  }
}

function inspect(file, source) {
  const issues = [];
  const server = file.startsWith('src/server/');
  function report(offset, message) {
    issues.push(file + ':' + source.slice(0, offset).split('\n').length + ' ' + message);
  }

  function check(offset, id, params = '') {
    if (!catalog.has(id)) return report(offset, 'unknown ' + id);
    if (server ? /^(edit|view)\./.test(id) : id.startsWith('server.')) {
      return report(offset, 'unavailable ' + id);
    }
    // An indirect ID or a params object supplied by a caller requires a rendered check.
    if (params === null) return;
    const value = catalog.get(id);
    const forms = typeof value === 'string' ? [value] : Object.values(value);
    const names = new Set(forms.flatMap(form => Array.from(form.matchAll(/\{(\w+)\}/g), m => m[1])));
    for (const name of names) {
      const key = new RegExp('(?:^|,)\\s*["\']?' + name + '["\']?\\s*(?=:|,|$)');
      if (!key.test(params.slice(1, -1))) report(offset, id + ' missing ' + name);
    }
  }

  if (file === 'index.html') {
    const html = source.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>|<\?[\s\S]*?\?>/g, blank);
    for (const match of html.matchAll(/(<\/?[\w-]+\b[^>]*>)([^<]*)/g)) {
      const [, tag, text] = match;
      const fields = new Map(Array.from(tag.matchAll(/\s([\w-]+)\s*=\s*(["'])(.*?)\2/gs), m => [m[1], m[3]]));
      for (const [field, id] of fields) {
        if (!field.startsWith('data-i18n')) continue;
        if (field === 'data-i18n-scope' && ['edit', 'manage'].includes(id)) continue;
        if (field !== 'data-i18n' && !attributes.some(name => field === 'data-i18n-' + name)) {
          report(match.index, 'unsupported ' + field);
        } else check(match.index, id);
      }
      for (const name of attributes) {
        const value = fields.get(name);
        if (!value || fields.has('data-i18n-' + name)) continue;
        if (name === 'placeholder' && fields.get('id') === 'input-link-url' && value === 'https://example.com') continue;
        if (hasWords(value)) report(match.index, 'untranslated ' + name);
      }
      if (!fields.has('data-i18n') && hasWords(text) && !fixedText(tag, text.trim())) {
        report(match.index, 'untranslated text');
      }
    }
  } else if (file === 'styles.html') {
    const css = source.replace(/\/\*[\s\S]*?\*\//g, blank);
    for (const m of css.matchAll(/\bcontent\s*:\s*(["'])(.*?)\1/g)) {
      if (hasWords(m[2])) report(m.index, 'untranslated content');
    }
  } else {
    inspectScript(source, server, check, report);
  }
  return issues;
}

test('unknown references and missing arguments are reported at the call site', () => {
  const issues = inspect('client.js', [
    "showToast(() => I18n.t('common.typo'), 'error');",
    "I18n.t('view.sceneCount');",
    "I18n.t('view.sceneCount', { other: count });",
    "I18n.t('server.setup');",
    "I18n.t('typo.close');",
    "I18n.t('view.sceneCount', null);",
    "I18n.t('view.sceneCount', { notcount: 1 });"
  ].join('\n'));
  assert.deepEqual(issues, [
    'client.js:1 unknown common.typo',
    'client.js:2 view.sceneCount missing count',
    'client.js:3 view.sceneCount missing count',
    'client.js:4 unavailable server.setup',
    'client.js:5 unknown typo.close',
    'client.js:6 view.sceneCount missing count',
    'client.js:7 view.sceneCount missing count'
  ]);
});

test('text and each attribute need independent, valid declarations', () => {
  const issues = inspect('index.html', [
    '<button data-i18n="common.typo" title="Close" aria-label="閉じる"></button>',
    '<input placeholder="Your name">',
    '<img alt="Photo">',
    '<img data-i18n-alt="common.unknown">',
    '<span data-i18n="view.sceneCount"></span>',
    '<span data-i18n-titel="common.close">Close</span>'
  ].join('\n'));
  assert.deepEqual(issues, [
    'index.html:1 unknown common.typo',
    'index.html:1 untranslated title',
    'index.html:1 untranslated aria-label',
    'index.html:2 untranslated placeholder',
    'index.html:3 untranslated alt',
    'index.html:4 unknown common.unknown',
    'index.html:5 view.sceneCount missing count',
    'index.html:6 unsupported data-i18n-titel',
    'index.html:6 untranslated text'
  ]);
});

test('dynamic labels, notifications, sheet menus and CSS cannot add untranslated copy', () => {
  for (const [file, code] of [
    ['client.js', "button.title = 'Close'"],
    ['client.js', "button.setAttribute('aria-label', '閉じる')"],
    ['client.js', "showToast('Saved', 'success')"],
    ['client.js', "showToast(() => 'Saved', 'success')"],
    ['client.js', "I18n.bind(el, () => 'Delete', 'title')"],
    ['client.js', "label.innerHTML = I18n.t('common.close')"],
    ['client.js', "label.textContent = active ? 'Open' : 'Close'"],
    ['client.js', "label.textContent = '保存'"],
    ['src/server/setup.js', "menu.addItem('Settings', 'setupSheets')"],
    ['styles.html', ".button::after { content: 'Save'; }"]
  ]) {
    assert.equal(inspect(file, code).length, 1, code);
  }
});

test('user data, schema values, decorative images and translated controls remain valid', () => {
  assert.deepEqual(inspect('index.html', [
    '<button data-i18n="common.save" data-i18n-title="common.save" title="Save"></button>',
    '<img alt=""><input data-i18n-placeholder="common.more">',
    '<span class="topbar-title">Hemisphere</span>',
    '<option value="ja" lang="ja">日本語</option>'
  ].join('\n')), []);
  assert.deepEqual(inspect('client.js', [
    "// I18n.t('view.typo')",
    "label.textContent = scene.name;",
    "I18n.bind(node, () => I18n.t('view.sceneCount', { count }), 'title');",
    "I18n.t('view.sceneCount', {\n count: Math.max(0, scenes.length)\n});"
  ].join('\n')), []);
  assert.deepEqual(inspect('src/server/main.js', "if (cell === '済') return;"), []);
  assert.deepEqual(inspect('src/server/setup.js', "ui.createMenu('Hemisphere');"), []);
  assert.deepEqual(inspect('src/server/setup.js', "ui.addItem(t('server.setup'), 'setupSheets');"), []);
  assert.deepEqual(inspect('client.js', "el.textContent = name; // I18n.t('view.typo')"), []);
  assert.deepEqual(inspect('client.js', 'el.title = \x60${scene.name}\x60;'), []);
  assert.deepEqual(inspect('styles.html', ".icon::before { content: ''; }"), []);
});

test('Node slices resolve real body and attribute IDs and have isolated language state', () => {
  const index = read('index.html');
  assert.equal(japaneseAttribute(index, 'bulk-input-trigger', 'title'), 'その他の操作');
  assert.equal(japaneseAttribute(index, 'bulk-input-trigger', 'aria-label'), 'その他の操作');
  assert.equal(japaneseText('<span data-i18n="common.close">Close</span>'), '閉じる');
  const ja = createI18n('ja');
  const en = createI18n('en');
  assert.equal(en.t('view.sceneCount', { count: 1 }), '1 scene');
  assert.equal(ja.t('view.sceneCount', { count: 2 }), '2件');
  ja.setLanguage('en');
  assert.equal(ja.t('common.close'), 'Close');
});

test('application sources use registered translations at display sites', () => {
  const files = ['index.html', 'styles.html'];
  for (const dir of ['src/client', 'src/server']) {
    for (const file of fs.readdirSync(path.join(root, dir))) {
      if (/\.(js|html)$/.test(file)) files.push(dir + '/' + file);
    }
  }
  const issues = files.flatMap(file => inspect(file, read(file)));
  assert.equal(issues.length, 0, issues.join('\n'));
});
