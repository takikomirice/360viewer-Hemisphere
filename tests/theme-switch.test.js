const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { clientBindings } = require('./helpers/i18n');

const rootDir = path.resolve(__dirname, '..');
const index = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const styles = fs.readFileSync(path.join(rootDir, 'styles.html'), 'utf8');
const app = fs.readFileSync(path.join(rootDir, 'app.html'), 'utf8');

function getFunctionSource(source, functionName) {
  const functionIndex = source.indexOf(`function ${functionName}(`);
  assert.notEqual(functionIndex, -1, `${functionName} should exist`);
  const braceIndex = source.indexOf('{', functionIndex);
  assert.notEqual(braceIndex, -1, `${functionName} should have a body`);

  let depth = 0;
  for (let index = braceIndex; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}') depth -= 1;
    if (depth === 0) return source.slice(functionIndex, index + 1);
  }

  throw new Error(`${functionName} body is not closed`);
}

function getButtonTag(id) {
  const match = index.match(new RegExp(`<button\\b[^>]*\\bid="${id}"[^>]*>`, 'i'));
  assert.ok(match, `${id} button should exist`);
  return match[0];
}

test('initial theme is resolved before the stylesheet is included', () => {
  const stylesIndex = index.indexOf('<?!= include("styles") ?>');
  const themeIndex = index.indexOf('data-theme');
  assert.notEqual(stylesIndex, -1, 'styles include should exist');
  assert.notEqual(themeIndex, -1, 'initial theme bootstrap should exist');
  assert.ok(themeIndex < stylesIndex, 'theme bootstrap should run before CSS');

  const bootstrap = index.slice(0, stylesIndex);
  assert.match(bootstrap, /hemisphereTheme/);
  assert.match(bootstrap, /localStorage\.getItem/);
  assert.match(bootstrap, /theme\s*===\s*['"]light['"]/);
  assert.match(bootstrap, /theme\s*===\s*['"]dark['"]/);
  assert.match(bootstrap, /matchMedia\(['"]\(prefers-color-scheme:\s*dark\)['"]\)/);
  assert.match(bootstrap, /document\.documentElement\.(?:dataset\.theme\s*=|setAttribute\(['"]data-theme['"])/);
  assert.doesNotMatch(bootstrap, /addEventListener\(\s*['"]change['"]/);
});

test('one theme button serves both public and editing modes', () => {
  const button = getButtonTag('toolbar-theme-toggle');
  assert.equal(index.match(/class="theme-toggle"/g).length, 1);
  assert.match(button, /\btype="button"/);
  assert.match(button, /\bonclick="toggleTheme\(\)"/);
  assert.match(button, /\baria-label="[^"]+"/);
  assert.match(button, /\btitle="[^"]+"/);
  assert.match(button, /\baria-pressed="(?:true|false)"/);
});

test('one shared client theme state applies, persists, and synchronizes the shared button', () => {
  const normalizeTheme = getFunctionSource(app, 'normalizeTheme');
  const applyTheme = getFunctionSource(app, 'applyTheme');
  const syncControls = getFunctionSource(app, 'syncThemeToggleButton');
  const toggleTheme = getFunctionSource(app, 'toggleTheme');

  assert.match(normalizeTheme, /light/);
  assert.match(normalizeTheme, /dark/);
  assert.match(applyTheme, /document\.documentElement/);
  assert.match(applyTheme, /localStorage\.setItem/);
  assert.match(applyTheme, /try\s*\{/);
  assert.match(applyTheme, /syncThemeToggleButton/);
  assert.match(syncControls, /toolbar-theme-toggle/);
  const button = {
    getAttribute(name) { return this[name]; },
    setAttribute(name, value) { this[name] = value; }
  };
  const context = {
    ...clientBindings('en', selector => selector.includes('[data-i18n-bound]') && 'data-i18n-bound' in button ? [button] : []),
    document: { getElementById: id => id === 'toolbar-theme-toggle' && button }
  };
  vm.runInNewContext(normalizeTheme + '\n' + syncControls, context);
  for (const [theme, en, ja] of [
    ['dark', 'Switch to light theme', 'ライトテーマに切り替える'],
    ['light', 'Switch to dark theme', 'ダークテーマに切り替える']
  ]) {
    context.syncThemeToggleButton(theme);
    for (const [language, label] of [['en', en], ['ja', ja]]) {
      context.I18n.setLanguage(language);
      assert.equal(button.title, label);
      assert.equal(button['aria-label'], label);
      assert.equal(button['aria-pressed'], String(theme === 'dark'));
    }
  }
  assert.match(toggleTheme, /applyTheme/);
});

test('theme CSS defines semantic dark surfaces and mutually exclusive icons', () => {
  assert.match(styles, /--theme-background\s*:/);
  assert.match(styles, /--theme-surface\s*:/);
  assert.match(styles, /--theme-text\s*:/);
  assert.match(styles, /--theme-border\s*:/);
  assert.match(styles, /--theme-focus-ring\s*:/);
  assert.match(styles, /html\[data-theme="dark"\]/);
  assert.match(styles, /color-scheme:\s*dark/);

  assert.match(styles, /#tour-header\s*\{[^}]*position:\s*fixed/);
  assert.match(styles, /\.theme-icon-sun\s*\{[^}]*display:\s*none/);
  assert.match(styles, /html\[data-theme="dark"\] \.theme-icon-moon\s*\{[^}]*display:\s*none/);
  assert.match(styles, /html\[data-theme="dark"\] \.theme-icon-sun\s*\{[^}]*display:\s*block/);
  assert.match(styles, /\.theme-toggle:focus-visible/);
});

test('dark theme selectors do not filter the panorama or 2D image', () => {
  assert.doesNotMatch(
    styles,
    /html\[data-theme="dark"\][^{]*(?:#panorama|#flat-map-container|#flat-map-img)[^{]*\{[^}]*\bfilter\s*:/
  );
});
